import {authenticationContext} from "../../../../system-foundations/authentication/infrastructure/authenticationContext.js";
import {check} from "../domain/stock-transfer.js";
import {IStockTransferRepository} from "../domain/IStockTransferRepository.js";

const columns=`id,transfer_number AS "transferNumber",status,version,reason,source_branch_id AS "sourceBranchId",
 destination_branch_id AS "destinationBranchId",requested_by AS "requestedBy",requested_at AS "requestedAt",
 approved_by AS "approvedBy",approved_at AS "approvedAt",dispatched_by AS "dispatchedBy",dispatched_at AS "dispatchedAt",
 received_by AS "receivedBy",received_at AS "receivedAt",cancelled_by AS "cancelledBy",cancelled_at AS "cancelledAt",
 rejected_by AS "rejectedBy",rejected_at AS "rejectedAt",rejection_reason AS "rejectionReason",
 cancellation_reason AS "cancellationReason",resolved_by AS "resolvedBy",resolved_at AS "resolvedAt"`;
const scope="tenant_id=$1 AND ($2::uuid IS NULL OR $2 IN (source_branch_id,destination_branch_id))";
const identifiers=`(SELECT identifier_value FROM inventory_unit_identifiers WHERE tenant_id=u.tenant_id
 AND inventory_unit_id=u.id AND identifier_type='SERIAL') AS "serialNumber",
 ARRAY(SELECT identifier_value FROM inventory_unit_identifiers WHERE tenant_id=u.tenant_id AND inventory_unit_id=u.id
 AND identifier_type='IMEI' ORDER BY identifier_value) AS imeis`;

export class PostgresStockTransferRepository extends IStockTransferRepository {
    constructor(client,actor) {
        super();
        this.client=client;
        this.actor=actor;
        this.tenant=actor.tenantId;
        this.branch=actor.role==="OWNER"?null:actor.branchId;
    }

    async rows(sql,args=[]) { return (await this.client.query(sql,[this.tenant,...args])).rows; }
    async one(sql,args) { return (await this.rows(sql,args))[0]; }

    async lockTenant() {
        const t=await this.one("SELECT status,deleted_at FROM tenants WHERE id=$1 FOR UPDATE");
        check(t && !t.deleted_at && ["active","trial"].includes(t.status),403,"Tenant unavailable");
    }

    async lockBranches(source,destination) {
        const rows=await this.rows("SELECT status,deleted_at FROM branches WHERE tenant_id=$1 AND id IN ($2,$3) ORDER BY id FOR SHARE",
            [source,destination]);
        check(rows.length===2,404,"Branch unavailable");
        check(rows.every(b=>!b.deleted_at && b.status==="active"),409,"Inactive branch");
    }

    async authorize(permission) {
        const a=this.actor;
        if (this.branch) {
            check(await this.one(`SELECT id FROM employees WHERE tenant_id=$1 AND id=$2 AND branch_id=$3
                AND employment_status='active' FOR SHARE`,[a.employeeId,this.branch]),403,"Manager assignment changed");
        }
        check(await this.one(`SELECT 1 ${authenticationContext} AND u.tenant_id=$1 AND u.id=$2 AND r.name=$3
          AND NOT u.must_change_password AND e.branch_id IS NOT DISTINCT FROM $4::uuid
          AND e.id IS NOT DISTINCT FROM $5::uuid AND EXISTS(SELECT FROM role_permissions rp JOIN permissions p
          ON p.id=rp.permission_id WHERE rp.role_id=r.id AND p.code=$6) FOR SHARE OF u`,
          [a.id,a.role,this.branch,a.employeeId,"stock_transfer:"+permission]),403,"Transfer access denied");
    }

    async replay(operation,key,request) {
        const saved=await this.one(`SELECT request=$5::jsonb AS matches,response FROM stock_transfer_idempotency
          WHERE tenant_id=$1 AND actor_id=$2 AND operation=$3 AND key=$4`,[this.actor.id,operation,key,request]);
        check(!saved || saved.matches,409,"Idempotency key reused");
        return saved?.response;
    }

    async save(operation,key,request,response) {
        await this.rows("INSERT INTO stock_transfer_idempotency VALUES($1,$2,$3,$4,$5,$6,$7)",
            [this.actor.id,operation,key,request,response,response.id]);
    }

    async header(id,lock=false) {
        const doc=await this.one(`SELECT ${columns} FROM stock_transfers WHERE ${scope} AND id=$3 ${lock?"FOR UPDATE":"FOR SHARE"}`,
            [this.branch,id]);
        check(doc,404,"Transfer unavailable");
        return doc;
    }

    async find(id,lock=false) {
        const doc=await this.header(id,lock);
        doc.items=await this.rows(`SELECT id,product_id AS "productId",requested_quantity AS quantity FROM stock_transfer_items
            WHERE tenant_id=$1 AND stock_transfer_id=$2 ORDER BY product_id`,[id]);
        doc.units=await this.rows(`SELECT u.id AS "inventoryUnitId",u.product_id AS "productId",a.status,${identifiers}
            FROM stock_transfer_units a JOIN inventory_units u ON u.tenant_id=a.tenant_id AND u.id=a.inventory_unit_id
            WHERE a.tenant_id=$1 AND a.stock_transfer_id=$2 ORDER BY u.id`,[id]);
        return doc;
    }

    async branches(id) {
        const result=await this.one(`SELECT source_branch_id AS source,destination_branch_id AS destination
            FROM stock_transfers WHERE ${scope} AND id=$3`,[this.branch,id]);
        check(result,404,"Transfer unavailable");
        return result;
    }

    async create(source,reason,items) {
        const products=await this.rows("SELECT id FROM products WHERE tenant_id=$1 AND id=ANY($2::uuid[]) AND is_active ORDER BY id FOR SHARE",
            [items.map(i=>i.productId)]);
        check(products.length===items.length,409,"Duplicate or unavailable product");
        const doc=await this.one(`INSERT INTO stock_transfers(tenant_id,source_branch_id,destination_branch_id,requested_by,reason)
            VALUES($1,$2,$3,$4,$5) RETURNING id`,[source,this.branch,this.actor.id,reason]);
        for (const item of items) await this.rows(`INSERT INTO stock_transfer_items(tenant_id,stock_transfer_id,product_id,requested_quantity)
            VALUES($1,$2,$3,$4)`,[doc.id,item.productId,item.quantity]);
        return doc.id;
    }

    async transition(doc,status,reason) {
        const stage={approved:"approved",rejected:"rejected",cancelled:"cancelled",in_transit:"dispatched",
            received:"received",resolved:"resolved"}[status];
        const extra=stage?`,${stage}_by=$5,${stage}_at=clock_timestamp()`:"";
        const why=reason?(status==="cancelled"?",cancellation_reason=$6":",rejection_reason=$6"):"";
        const row=await this.one(`UPDATE stock_transfers SET status=$4,version=version+1,updated_at=clock_timestamp()${extra}${why}
            WHERE tenant_id=$1 AND id=$2 AND version=$3 RETURNING id`,
            [doc.id,doc.version,status,...(stage?[this.actor.id]:[]),...(reason?[reason]:[])]);
        check(row,409,"Transfer changed");
    }

    async attempt(doc,receipt) {
        return this.one(`INSERT INTO stock_transfer_receipt_attempts(tenant_id,stock_transfer_id,version,attempted_by,receipt)
            VALUES($1,$2,$3,$4,$5) RETURNING id`,[doc.id,doc.version+1,this.actor.id,receipt]);
    }

    async latest(doc) {
        return this.one("SELECT id,receipt FROM stock_transfer_receipt_attempts WHERE tenant_id=$1 AND stock_transfer_id=$2 AND version=$3",
            [doc.id,doc.version]);
    }

    async event(old,next,metadata) {
        await this.rows(`INSERT INTO stock_transfer_events(tenant_id,stock_transfer_id,version,actor_user_id,previous_status,new_status,metadata)
            VALUES($1,$2,$3,$4,$5,$6,$7)`,[next.id,next.version,this.actor.id,old?.status,next.status,metadata]);
    }

    async recipients(doc) {
        return this.rows(`SELECT u.id,r.name ${authenticationContext} AND u.tenant_id=$1 AND NOT u.must_change_password
            AND (r.name='OWNER' OR r.name='MANAGER' AND e.branch_id IN ($2,$3)) ORDER BY u.id FOR SHARE OF u`,
            [doc.sourceBranchId,doc.destinationBranchId]);
    }

    async page(operation,doc,{page,limit,q="",status,direction="all",actionable=false}) {
        const queries={
            read:[`SELECT ${columns} FROM stock_transfers t WHERE ${scope} AND ($3::text IS NULL OR status=$3)
                AND ($4='all' OR ($4='incoming' AND destination_branch_id=$2)
                    OR ($4='outgoing' AND source_branch_id=$2))
                AND (NOT $5::boolean OR (status='pending_approval' AND source_branch_id=$2 AND requested_by<>$6
                    AND EXISTS(SELECT FROM branches b WHERE b.tenant_id=t.tenant_id AND b.id=t.source_branch_id
                        AND b.status='active' AND b.deleted_at IS NULL)
                    AND EXISTS(SELECT FROM branches b WHERE b.tenant_id=t.tenant_id AND b.id=t.destination_branch_id
                        AND b.status='active' AND b.deleted_at IS NULL)))
                AND ($7='' OR strpos(lower(transfer_number),lower($7))>0
                    OR EXISTS(SELECT FROM branches b WHERE b.tenant_id=t.tenant_id
                        AND b.id IN (t.source_branch_id,t.destination_branch_id) AND strpos(lower(b.branch_name),lower($7))>0)
                    OR EXISTS(SELECT FROM stock_transfer_items i JOIN products p
                        ON p.tenant_id=i.tenant_id AND p.id=i.product_id
                        WHERE i.tenant_id=t.tenant_id AND i.stock_transfer_id=t.id AND strpos(lower(p.name),lower($7))>0))
                ORDER BY requested_at DESC,id`,this.branch,status,direction,actionable,this.actor.id,q],
            sources:["SELECT id,branch_name AS name FROM branches WHERE tenant_id=$1 AND id<>$2 AND status='active' AND deleted_at IS NULL ORDER BY branch_name,id",this.branch],
            history:[`SELECT version,actor_user_id AS "actorId",previous_status AS "previousStatus",new_status AS "newStatus",
                metadata,created_at AS "createdAt" FROM stock_transfer_events WHERE tenant_id=$1 AND stock_transfer_id=$2 ORDER BY version`,doc?.id],
            attempts:[`SELECT id,version,receipt,attempted_by AS "attemptedBy",created_at AS "createdAt"
                FROM stock_transfer_receipt_attempts WHERE tenant_id=$1 AND stock_transfer_id=$2 ORDER BY version DESC`,doc?.id],
            eligible:[`SELECT u.id,u.product_id AS "productId",${identifiers} FROM inventory_units u
                JOIN stock_transfer_items i ON i.tenant_id=u.tenant_id AND i.product_id=u.product_id
                WHERE u.tenant_id=$1 AND i.stock_transfer_id=$2 AND u.branch_id=$3 AND u.status='AVAILABLE'
                AND NOT EXISTS(SELECT FROM purchase_return_unit_claims c WHERE c.tenant_id=u.tenant_id AND c.inventory_unit_id=u.id)
                AND EXISTS(SELECT FROM inventory_unit_identifiers x WHERE x.tenant_id=u.tenant_id AND x.inventory_unit_id=u.id
                AND strpos(x.normalized_value,upper($4))>0) ORDER BY u.id`,doc?.id,this.branch,q]
        };
        const [query,...args]=queries[operation];
        const result=await this.one(`WITH matches AS (${query}) SELECT count(*)::int total,
          (SELECT json_agg(m) FROM (SELECT * FROM matches LIMIT $${args.length+2} OFFSET $${args.length+3}) m) data FROM matches`,
          [...args,limit,(page-1)*limit]);
        return {data:result.data??[],pagination:{page,limit,total:result.total,totalPages:Math.ceil(result.total/limit)}};
    }
}
