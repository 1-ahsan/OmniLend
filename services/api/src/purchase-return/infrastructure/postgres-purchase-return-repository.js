import {IPurchaseReturnRepository} from "../domain/IPurchaseReturnRepository.js";
import {check} from "../domain/purchase-return.js";
import {readPage} from "../../vendor-ledger/infrastructure/postgres-vendor-ledger-repository.js";
import {authenticationContext} from "../../security/authentication/infrastructure/repositories/PostgresAuthRepository.js";

const columns=`r.id,r.branch_id AS "branchId",r.purchase_id AS "purchaseId",r.vendor_id AS "vendorId",
 r.reference_number AS "referenceNumber",r.status,r.version,r.reason,r.total_quantity AS "totalQuantity",
 r.total_amount AS "totalAmount",r.created_by AS "createdBy",r.created_at AS "createdAt",r.submitted_at AS "submittedAt",
 r.approved_by AS "approvedBy",r.approved_at AS "approvedAt",r.approval_mode AS "approvalMode",
 r.rejected_by AS "rejectedBy",r.rejected_at AS "rejectedAt",r.rejection_reason AS "rejectionReason"`;
const scope=`r.tenant_id=$1 AND ($2::uuid IS NULL OR r.branch_id=$2) AND ($3::uuid IS NULL OR r.created_by=$3)`;
const identifiers=`CROSS JOIN LATERAL (SELECT max(identifier_value) FILTER(WHERE identifier_type='SERIAL') AS "serialNumber",
 coalesce(json_agg(identifier_value ORDER BY identifier_value) FILTER(WHERE identifier_type='IMEI'),'[]') imeis
 FROM inventory_unit_identifiers WHERE tenant_id=u.tenant_id AND inventory_unit_id=u.id) ids`;

export class PostgresPurchaseReturnRepository extends IPurchaseReturnRepository {
    constructor(client,actor) {
        super();
        this.client=client;
        this.actor=actor;
        this.branch=actor.role==="OWNER"?null:actor.branchId;
        this.creator=actor.role==="DATA_OPERATOR"?actor.id:null;
    }

    async rows(sql,args=[]) { return (await this.client.query(sql,[this.actor.tenantId,...args])).rows; }
    async one(sql,args) { return (await this.rows(sql,args))[0]; }

    async lockPurchase(id) {
        const p=await this.one(`SELECT id,vendor_id FROM purchases WHERE tenant_id=$1 AND branch_id=$2
            AND id=$3 AND status='received' AND received_at IS NOT NULL FOR UPDATE`,[this.branch,id]);
        check(p,404,"Received purchase unavailable");
        return p;
    }

    async resolve(id,selectors,returnId) {
        return this.rows(`SELECT u.id AS "inventoryUnitId",i.unit_cost AS "unitCost"
            FROM jsonb_to_recordset($4) AS s(kind text,value text,"inventoryUnitId" uuid)
            LEFT JOIN inventory_unit_identifiers d ON d.tenant_id=$1 AND d.identifier_type=s.kind AND d.normalized_value=upper(s.value)
            JOIN inventory_units u ON u.tenant_id=$1 AND u.id=coalesce(s."inventoryUnitId",d.inventory_unit_id)
            JOIN purchase_items i ON i.tenant_id=u.tenant_id AND i.purchase_id=u.purchase_id AND i.id=u.purchase_item_id
            LEFT JOIN purchase_return_unit_claims c ON c.tenant_id=u.tenant_id AND c.inventory_unit_id=u.id
            WHERE u.branch_id=$2 AND u.origin_branch_id=$2 AND u.purchase_id=$3 AND u.status='AVAILABLE'
            AND c.purchase_return_id IS NOT DISTINCT FROM $5::uuid ORDER BY u.id FOR UPDATE OF u FOR SHARE OF i`,
            [this.branch,id,JSON.stringify(selectors),returnId]);
    }

    async replay(key,hash) {
        const r=await this.one("SELECT id,request_hash FROM purchase_returns WHERE tenant_id=$1 AND created_by=$2 AND idempotency_key=$3",
            [this.actor.id,key]);
        if (!r) return;
        check(r.request_hash===hash,409,"Idempotency key reused");
        return this.find(r.id);
    }

    async create(p,why,values,key,hash) {
        const {id}=await this.one(`WITH counter AS (INSERT INTO purchase_return_counters VALUES($1,1)
            ON CONFLICT(tenant_id) DO UPDATE SET last_number=purchase_return_counters.last_number+1 RETURNING last_number::text n)
            INSERT INTO purchase_returns(tenant_id,branch_id,purchase_id,vendor_id,reason,total_quantity,total_amount,
                created_by,idempotency_key,request_hash,reference_number)
            SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'PRT-'||lpad(n,greatest(6,length(n)),'0') FROM counter RETURNING id`,
            [this.branch,p.id,p.vendor_id,why,values.totalQuantity,values.totalAmount,this.actor.id,key,hash]);
        return this.snapshot(id,values.units);
    }

    async edit(old,why,values) {
        await this.rows(`UPDATE purchase_returns SET reason=$3,total_amount=$4,total_quantity=$5,updated_at=now(),
            version=version+1,selection_version=version+1 WHERE tenant_id=$1 AND id=$2 AND created_by=$6 AND branch_id=$7`,
            [old.id,why,values.totalAmount,values.totalQuantity,this.actor.id,this.branch]);
        return this.snapshot(old.id,values.units);
    }

    async snapshot(id,units) {
        await this.rows(`INSERT INTO purchase_return_units(tenant_id,purchase_return_id,return_version,purchase_id,
                inventory_unit_id,purchase_item_id,product_id,unit_cost)
            SELECT r.tenant_id,r.id,r.selection_version,r.purchase_id,u.id,i.id,u.product_id,i.unit_cost
            FROM purchase_returns r JOIN inventory_units u ON u.tenant_id=r.tenant_id AND u.purchase_id=r.purchase_id
            JOIN purchase_items i ON i.tenant_id=u.tenant_id AND i.id=u.purchase_item_id
            WHERE r.tenant_id=$1 AND r.id=$2 AND u.id=ANY($3::uuid[])`,[id,units.map(u=>u.inventoryUnitId)]);
        return this.find(id);
    }

    async transition(old,status,why=null,automatic=false) {
        const row=await this.one(`UPDATE purchase_returns SET status=$4,updated_at=now(),version=version+1,
            approved_by=CASE WHEN $4='approved' THEN $5::uuid END,approved_at=CASE WHEN $4='approved' THEN clock_timestamp() END,
            approval_mode=CASE WHEN $4='approved' THEN $6::text END,
            rejected_by=CASE WHEN $4='rejected' THEN $5::uuid END,rejected_at=CASE WHEN $4='rejected' THEN now() END,
            rejection_reason=$7,submitted_at=CASE WHEN $4='pending_approval' THEN now() ELSE submitted_at END
            WHERE tenant_id=$1 AND branch_id=$2 AND id=$3 AND version=$8 RETURNING id`,
            [this.branch,old.id,status,this.actor.id,automatic?"automatic":"manual",why,old.version]);
        check(row,409,"Return changed");
        return this.find(old.id);
    }

    async claim(r) {
        const rows=await this.rows(`INSERT INTO purchase_return_unit_claims(tenant_id,purchase_return_id,return_version,inventory_unit_id)
            SELECT r.tenant_id,r.id,r.selection_version,s.inventory_unit_id FROM purchase_returns r JOIN purchase_return_units s
            ON s.tenant_id=r.tenant_id AND s.purchase_return_id=r.id AND s.return_version=r.selection_version
            WHERE r.tenant_id=$1 AND r.id=$2 ORDER BY s.inventory_unit_id RETURNING inventory_unit_id`,[r.id]);
        check(rows.length===r.totalQuantity,409,"Incomplete reservation");
    }

    async release(r) {
        const rows=await this.rows("DELETE FROM purchase_return_unit_claims WHERE tenant_id=$1 AND purchase_return_id=$2 RETURNING inventory_unit_id",[r.id]);
        check(rows.length===r.totalQuantity,409,"Incomplete reservation");
    }

    async find(id,lock=false) {
        const result=await this.one(`SELECT ${columns},(SELECT json_agg(json_build_object('inventoryUnitId',u.id,
            'purchaseItemId',s.purchase_item_id,'productId',s.product_id,'unitCost',s.unit_cost::text,
            'serialNumber',ids."serialNumber",'imeis',ids.imeis) ORDER BY u.id)
            FROM purchase_return_units s JOIN inventory_units u ON u.tenant_id=s.tenant_id AND u.id=s.inventory_unit_id
            ${identifiers} WHERE s.tenant_id=r.tenant_id AND s.purchase_return_id=r.id AND s.return_version=r.selection_version) units
            FROM purchase_returns r WHERE ${scope} AND r.id=$4 ${lock?"FOR UPDATE":"FOR SHARE"}`,[this.branch,this.creator,id]);
        check(result,404,"Return unavailable");
        return result;
    }

    async event(event,old,next) {
        await this.rows(`INSERT INTO purchase_return_events(tenant_id,purchase_return_id,version,event_type,previous_values,new_values,created_by)
            VALUES($1,$2,$3,$4,$5,$6,$7)`,[next.id,next.version,event,old,next,this.actor.id]);
    }

    async recipients(audience,r) {
        const rows=audience==="managers"?await this.rows(`SELECT u.id ${authenticationContext}
            AND u.tenant_id=$1 AND r.name='MANAGER' AND e.branch_id=$2 AND NOT u.must_change_password
            AND EXISTS(SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
            WHERE rp.role_id=r.id AND p.code='purchase_return:approve')`,[r.branchId]):
            await this.rows(`SELECT id FROM users WHERE tenant_id=$1 AND status='active' AND deleted_at IS NULL
            AND CASE WHEN $2::uuid IS NULL THEN account_type='tenant_owner' ELSE id=$2 END FOR SHARE`,
            [audience==="operator"?r.createdBy:null]);
        return rows.map(u=>u.id);
    }

    async list(f,page) {
        return readPage(this,page,`SELECT ${columns} FROM purchase_returns r WHERE ${scope}
            AND ($4::uuid IS NULL OR purchase_id=$4) AND ($5::uuid IS NULL OR vendor_id=$5)
            AND ($6::text IS NULL OR status=$6) AND ($7::date IS NULL OR created_at>=$7)
            AND ($8::date IS NULL OR created_at<$8::date+1) ORDER BY created_at DESC,id`,
            [f.branchId,this.creator,f.purchaseId,f.vendorId,f.status,f.from,f.to]);
    }

    async eligible(f,page) {
        return readPage(this,page,`SELECT u.id,u.id AS "inventoryUnitId",u.product_id AS "productId",
            u.purchase_id AS "purchaseId",u.purchase_item_id AS "purchaseItemId",p.reference_number AS "purchaseReference",
            ids.*,u.status,true AS returnable FROM inventory_units u JOIN purchases p
            ON p.tenant_id=u.tenant_id AND p.id=u.purchase_id AND p.branch_id=u.branch_id
            JOIN branches b ON b.tenant_id=p.tenant_id AND b.id=p.branch_id ${identifiers}
            WHERE u.tenant_id=$1 AND ($2::uuid IS NULL OR u.branch_id=$2) AND u.branch_id=u.origin_branch_id
            AND p.status='received' AND p.received_at IS NOT NULL AND b.status='active' AND b.deleted_at IS NULL
            AND u.status='AVAILABLE' AND NOT EXISTS(SELECT FROM purchase_return_unit_claims c
                WHERE c.tenant_id=u.tenant_id AND c.inventory_unit_id=u.id)
            AND ($3::uuid IS NULL OR u.purchase_id=$3) AND ($4::uuid IS NULL OR u.product_id=$4)
            AND EXISTS(SELECT FROM inventory_unit_identifiers d WHERE d.tenant_id=u.tenant_id
                AND d.inventory_unit_id=u.id AND strpos(d.normalized_value,upper($5))>0)
            ORDER BY u.id`,[this.branch,f.purchaseId,f.productId,f.q]);
    }

    async history(id,page) {
        return readPage(this,page,`SELECT e.id,e.version,e.event_type AS event,e.created_at AS "createdAt",
            e.created_by AS "createdBy",e.previous_values AS "previousValues",
            e.new_values-'reconciliation'-'ledgerEntryId' AS "newValues"
            FROM purchase_return_events e JOIN purchase_returns r ON r.tenant_id=e.tenant_id AND r.id=e.purchase_return_id
            WHERE ${scope} AND r.id=$4 ORDER BY e.created_at DESC,e.id`,[this.branch,this.creator,id]);
    }

    async reconciliation(id) {
        const row=await this.one(`SELECT new_values->'reconciliation' AS result FROM purchase_return_events
            WHERE tenant_id=$1 AND purchase_return_id=$2 AND event_type IN ('approved','auto_approved')`,[id]);
        check(row,409,"Missing reconciliation");
        return row.result;
    }
}
