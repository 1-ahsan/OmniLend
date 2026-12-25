import { IPurchaseRepository } from "../domain/IPurchaseRepository.js";
import { authenticationContext } from "../../../../system-foundations/authentication/infrastructure/authenticationContext.js";
import { check } from "../domain/purchase.js";

const columns = `p.id,p.reference_number AS "referenceNumber",p.status,p.version,p.notes,
    p.purchase_date::text AS "purchaseDate",p.vendor_id AS "vendorId",p.branch_id AS "branchId",
    p.created_by AS "createdBy",p.approved_by AS "approvedBy",p.approved_at AS "approvedAt",
    p.rejected_by AS "rejectedBy",p.rejection_reason AS "rejectionReason",p.received_at AS "receivedAt",
    p.total_amount::text AS "totalAmount",p.created_at AS "createdAt",
    (SELECT coalesce(sum(quantity),0)::int FROM purchase_items WHERE tenant_id=p.tenant_id AND purchase_id=p.id) AS "totalQuantity"`;
const scope = `p.tenant_id=$1 AND ($2::uuid IS NULL OR p.branch_id=$2)
    AND ($3::uuid IS NULL OR p.created_by=$3)`;

export class PostgresPurchaseRepository extends IPurchaseRepository {
    constructor(client, actor) {
        super();
        this.client = client;
        this.actor = actor;
        this.tenant = actor.tenantId;
        this.scope = [this.tenant,actor.role === "OWNER" ? null : actor.branchId,
            actor.role === "DATA_OPERATOR" ? actor.id : null];
    }

    async rows(sql, args) { return (await this.client.query(sql,args)).rows; }
    async one(sql, args) { return (await this.rows(sql,args))[0]; }

    async authorize(permission) {
        const a = this.actor;
        const user = await this.one(`SELECT 1 ${authenticationContext}
            AND u.tenant_id=$1 AND u.id=$2 AND r.name=$3 AND NOT u.must_change_password
            AND e.branch_id IS NOT DISTINCT FROM $4::uuid AND e.id IS NOT DISTINCT FROM $5::uuid
            AND EXISTS(SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                WHERE rp.role_id=r.id AND p.code=$6) FOR SHARE OF u`,
            [this.tenant,a.id,a.role,a.branchId,a.employeeId,"purchase:"+permission]);
        check(user,403,"Purchase access denied");
    }

    async lockBranch(id) {
        const tenant = await this.one("SELECT status,deleted_at FROM tenants WHERE id=$1 FOR UPDATE",[this.tenant]);
        check(tenant && !tenant.deleted_at && ["active","trial"].includes(tenant.status),403,"Tenant unavailable");
        const branch = await this.one(`SELECT status,deleted_at FROM branches WHERE tenant_id=$1
            AND id=coalesce($2::uuid,(SELECT branch_id FROM purchases
            WHERE tenant_id=$1 AND id=$3)) FOR SHARE`,[this.tenant,this.scope[1],id]);
        check(branch,404,"Branch unavailable");
        check(!branch.deleted_at && branch.status==="active",409,"Branch unavailable");
    }

    async lockPurchase(id) {
        const row = await this.one(`SELECT p.id FROM purchases p WHERE ${scope} AND p.id=$4 FOR UPDATE`,[...this.scope,id]);
        check(row,404,"Purchase unavailable");
        return this.find(id);
    }

    async find(id) {
        const result = await this.one(`SELECT ${columns},
            coalesce((SELECT json_agg(json_build_object('id',i.id,'productId',i.product_id,'unitCost',i.unit_cost::text,
                'quantity',i.quantity,'subtotal',i.subtotal::text,'units',coalesce((
                    SELECT json_agg(json_build_object('serialNumber',d.serial,'imeis',d.imeis) ORDER BY u.line_position)
                    FROM purchase_item_units u CROSS JOIN LATERAL (
                        SELECT max(identifier_value) FILTER(WHERE identifier_type='SERIAL') serial,
                            coalesce(json_agg(identifier_value ORDER BY identifier_value) FILTER(WHERE identifier_type='IMEI'),'[]') imeis
                        FROM purchase_item_unit_identifiers WHERE tenant_id=u.tenant_id AND purchase_item_unit_id=u.id
                    ) d WHERE u.tenant_id=i.tenant_id AND u.purchase_item_id=i.id),'[]')) ORDER BY i.id)
                FROM purchase_items i WHERE i.tenant_id=p.tenant_id AND i.purchase_id=p.id),'[]') items
            FROM purchases p WHERE ${scope} AND p.id=$4`,[...this.scope,id]);
        check(result,404,"Purchase unavailable");
        if (result.status==="received") {
            result.receivedQuantity=result.totalQuantity;
            const summary=await this.one(`SELECT coalesce(sum(total_quantity) FILTER(WHERE status='approved'),0)::int AS "returnedQuantity",
                coalesce(sum(total_quantity) FILTER(WHERE status='pending_approval'),0)::int AS "pendingReturnQuantity",
                approved_return_value($1,$2) AS "returnedAmount",
                $3::numeric-approved_return_value($1,$2) AS "effectiveObligation"
                FROM purchase_returns WHERE tenant_id=$1 AND purchase_id=$2`,[this.tenant,id,result.totalAmount]);
            Object.assign(result,summary,{returnState:!summary.returnedQuantity?"NOT_RETURNED":
                summary.returnedQuantity===result.totalQuantity?"FULLY_RETURNED":"PARTIALLY_RETURNED"});
        }
        return result;
    }

    async list(f,id) {
        const source = id ? `SELECT c.id,c.reason,c.corrected_by AS "correctedBy",c.created_at AS "createdAt",
            c.previous_values AS "previousValues",c.new_values AS "newValues"
            FROM purchases p JOIN purchase_corrections c ON c.tenant_id=p.tenant_id AND c.purchase_id=p.id
            WHERE ${scope} AND p.id=$6` : `SELECT ${columns} FROM purchases p WHERE ${scope}
            AND ($6::uuid IS NULL OR p.branch_id=$6) AND ($7::uuid IS NULL OR p.vendor_id=$7)
            AND ($8::text IS NULL OR p.status=$8) AND ($9::date IS NULL OR p.purchase_date >= $9)
            AND ($10::date IS NULL OR p.purchase_date <= $10)
            AND ($11::uuid IS NULL OR EXISTS(SELECT FROM purchase_items WHERE tenant_id=p.tenant_id
                AND purchase_id=p.id AND product_id=$11))
            AND strpos(lower(p.reference_number),lower($12))>0`;
        return this.one(`WITH matches AS (${source})
            SELECT (SELECT count(*)::int FROM matches) total,coalesce((SELECT json_agg(m) FROM
            (SELECT * FROM matches ORDER BY "createdAt" DESC,id LIMIT $4 OFFSET $5) m),'[]') data`,
            [...this.scope,f.limit,f.offset,...(id ? [id] : [f.branchId,f.vendorId,f.status,f.fromDate,f.toDate,f.productId,f.q])]);
    }

    async replay(key,hash) {
        const row = await this.one(`SELECT id,request_hash FROM purchases WHERE tenant_id=$1
            AND created_by=$2 AND idempotency_key=$3`,[this.tenant,this.actor.id,key]);
        if (!row) return;
        check(row.request_hash===hash,409,"Idempotency key already used");
        return this.find(row.id);
    }

    async create(body,vendor,key,hash) {
        const a = this.actor;
        return (await this.one(`INSERT INTO purchases(tenant_id,branch_id,operator_id,created_by,vendor_id,
            purchase_date,notes,status,submitted_at,idempotency_key,request_hash)
            VALUES($1,$2,$3,$4,$5,coalesce($6::date,current_date),$7,'pending_approval',now(),$8,$9) RETURNING id`,
            [this.tenant,a.branchId,a.employeeId,a.id,vendor,body.purchaseDate,body.notes,key,hash])).id;
    }

    async validateProducts(items) {
        const ids = [...new Set(items.map(i=>i.productId.toLowerCase()))];
        const products = await this.rows(`SELECT id FROM products WHERE tenant_id=$1 AND id=ANY($2::uuid[])
            AND is_active ORDER BY id FOR SHARE`,[this.tenant,ids]);
        check(products.length===ids.length,409,"Product unavailable");
    }

    async replaceItems(id,items) {
        await this.validateProducts(items);
        await this.rows("DELETE FROM purchase_items WHERE tenant_id=$1 AND purchase_id=$2",[this.tenant,id]);
        for (const item of items) {
            const line = await this.one(`INSERT INTO purchase_items(tenant_id,purchase_id,product_id,quantity,unit_cost)
                VALUES($1,$2,$3,$4,$5) RETURNING id`,[this.tenant,id,item.productId,item.quantity,item.unitCost]);
            await this.rows(`WITH input AS (SELECT value,ord FROM jsonb_array_elements($4::jsonb) WITH ORDINALITY x(value,ord)),
                units AS (INSERT INTO purchase_item_units(tenant_id,purchase_id,purchase_item_id,line_position)
                    SELECT $1,$2,$3,ord FROM input RETURNING id,line_position)
                INSERT INTO purchase_item_unit_identifiers(tenant_id,purchase_item_unit_id,identifier_type,identifier_value)
                SELECT $1,u.id,d.kind,d.val FROM units u JOIN input i ON i.ord=u.line_position CROSS JOIN LATERAL (
                    SELECT 'SERIAL' kind,i.value->>'serialNumber' val UNION ALL
                    SELECT 'IMEI',jsonb_array_elements_text(i.value->'imeis')) d`,
                [this.tenant,id,line.id,JSON.stringify(item.units.map(u=>({...u,serialNumber:u.serialNumber.trim()})))]);
        }
    }

    async reserve(id,active) {
        if (active) {
            const conflict = await this.one(`SELECT 1 FROM purchase_item_units u
                JOIN purchase_item_unit_identifiers d ON d.tenant_id=u.tenant_id AND d.purchase_item_unit_id=u.id
                JOIN inventory_unit_identifiers i ON i.tenant_id=d.tenant_id AND i.identifier_type=d.identifier_type AND i.normalized_value=d.normalized_value
                WHERE u.tenant_id=$1 AND u.purchase_id=$2 LIMIT 1`,[this.tenant,id]);
            check(!conflict,409,"Identifier already received");
        }
        await this.rows(`UPDATE purchase_item_unit_identifiers d SET reservation_active=$3
            FROM purchase_item_units u WHERE u.tenant_id=$1 AND u.purchase_id=$2
            AND d.tenant_id=u.tenant_id AND d.purchase_item_unit_id=u.id`,[this.tenant,id,active]);
    }

    async save(id,status,body={},increment=true) {
        const a = this.actor;
        await this.rows(`UPDATE purchases p SET status=$3::varchar,updated_by=$4,updated_at=clock_timestamp(),
            version=version+$5,notes=CASE WHEN $6 THEN $7 ELSE notes END,
            purchase_date=coalesce($8,purchase_date),vendor_id=coalesce($9,vendor_id),
            total_amount=CASE WHEN p.status='received' AND NOT $11 THEN p.total_amount ELSE
                (SELECT sum(subtotal) FROM purchase_items WHERE tenant_id=p.tenant_id AND purchase_id=p.id) END,
            manager_id=CASE WHEN $3='approved' THEN $10 ELSE manager_id END,
            approved_by=CASE WHEN $3='approved' THEN $4 ELSE approved_by END,
            approved_at=CASE WHEN $3='approved' THEN clock_timestamp() ELSE approved_at END,
            received_at=CASE WHEN $3='received' THEN coalesce(received_at,clock_timestamp()) ELSE received_at END
            WHERE tenant_id=$1 AND id=$2`,[this.tenant,id,status,a.id,increment?1:0,
            "notes" in body,body.notes,body.purchaseDate,body.vendorId,a.employeeId,Boolean(body.items)]);
        return this.find(id);
    }

    async decide(id,reason) {
        await this.rows(`UPDATE purchases SET rejected_by=$3,rejected_at=CASE WHEN $3::uuid IS NULL THEN NULL ELSE now() END,
            rejection_reason=$4,manager_id=NULL,submitted_at=CASE WHEN $3::uuid IS NULL THEN now() ELSE submitted_at END,
            status=CASE WHEN $3::uuid IS NULL THEN 'pending_approval' ELSE status END
            WHERE tenant_id=$1 AND id=$2`,[this.tenant,id,reason ? this.actor.id : null,reason]);
    }

    async setCosts(id,items) {
        for (const item of items) {
            const changed = await this.one(`UPDATE purchase_items SET unit_cost=$4
                WHERE tenant_id=$1 AND purchase_id=$2 AND id=$3 RETURNING id`,[this.tenant,id,item.purchaseItemId,item.unitCost]);
            check(changed,400,"Unknown purchase item");
        }
    }

    async hasReceipts(id) {
        return Boolean(await this.one("SELECT 1 FROM inventory_units WHERE tenant_id=$1 AND purchase_id=$2 LIMIT 1",
            [this.tenant,id]));
    }

    async dependencies(id) {
        // Sales currently identify products, not individual purchased units.
        const row = await this.one(`SELECT EXISTS(SELECT FROM purchase_returns WHERE tenant_id=$1 AND purchase_id=$2 AND status IN ('pending_approval','approved'))
            OR EXISTS(SELECT FROM vendor_payments WHERE tenant_id=$1 AND purchase_id=$2)
            OR EXISTS(SELECT FROM effective_vendor_allocations WHERE tenant_id=$1 AND purchase_id=$2)
            OR EXISTS(SELECT FROM inventory_units u WHERE u.tenant_id=$1 AND u.purchase_id=$2 AND
                (u.status <> 'AVAILABLE' OR u.branch_id<>u.origin_branch_id OR EXISTS(
                    SELECT FROM sales s JOIN sale_items i ON i.tenant_id=s.tenant_id AND i.sale_id=s.id
                    WHERE s.tenant_id=u.tenant_id AND s.branch_id=u.origin_branch_id AND i.product_id=u.product_id)))
            OR (SELECT count(*) FROM inventory_units WHERE tenant_id=$1 AND purchase_id=$2)
                IS DISTINCT FROM (SELECT sum(quantity) FROM purchase_items WHERE tenant_id=$1 AND purchase_id=$2) blocked`,
            [this.tenant,id]);
        return row.blocked;
    }

    async correction(old,next,reason) {
        await this.rows(`INSERT INTO purchase_corrections(tenant_id,branch_id,purchase_id,corrected_by,reason,
            previous_values,new_values,previous_version,new_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [this.tenant,old.branchId,old.id,this.actor.id,reason,old,next,old.version,next.version]);
    }

    async recipients(branch,operator) {
        if (operator) {
            const rows=await this.rows("SELECT id FROM users WHERE tenant_id=$1 AND id=$2 AND status='active' AND deleted_at IS NULL FOR SHARE",
                [this.tenant,operator]);
            return rows.map(row=>row.id);
        }
        const rows = branch ? await this.rows(`SELECT u.id ${authenticationContext}
            AND u.tenant_id=$1 AND r.name='MANAGER' AND e.branch_id=$2 AND NOT u.must_change_password
            AND EXISTS(SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                WHERE rp.role_id=r.id AND p.code='purchase:approve')`,[this.tenant,branch])
            : await this.rows(`SELECT id FROM users WHERE tenant_id=$1 AND account_type='tenant_owner'
                AND status='active' AND deleted_at IS NULL`,[this.tenant]);
        return rows.map(row=>row.id);
    }
}
