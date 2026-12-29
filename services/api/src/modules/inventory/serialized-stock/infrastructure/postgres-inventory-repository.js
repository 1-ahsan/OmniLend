import { authenticationContext } from "../../../../system-foundations/authentication/infrastructure/authenticationContext.js";
import { IInventoryRepository } from "../domain/IInventoryRepository.js";
import { check } from "../domain/inventory-unit.js";

const productMatch = `strpos(lower(concat_ws(' ',p.name,p.company,p.model)),lower($4))>0`;
const unitMatch = `EXISTS (SELECT FROM inventory_unit_identifiers i WHERE i.tenant_id=u.tenant_id
    AND i.inventory_unit_id=u.id AND strpos(i.normalized_value,upper($4))>0)`;

const summary = `
    SELECT p.id AS "productId",p.name,p.company,p.model,sum(s.quantity) AS "availableQuantity",
        json_agg(json_build_object('branchId',b.id,'branchName',b.branch_name,'availableQuantity',s.quantity)
            ORDER BY b.branch_name,b.id) AS branches
    FROM branch_inventory s JOIN products p ON (p.tenant_id,p.id)=(s.tenant_id,s.product_id)
    JOIN branches b ON (b.tenant_id,b.id)=(s.tenant_id,s.branch_id)
    WHERE s.tenant_id=$1 AND ($2::uuid IS NULL OR s.branch_id=$2) AND ($3::uuid IS NULL OR p.id=$3)
        AND ($4='' OR ${productMatch} OR EXISTS(SELECT FROM inventory_units u
            WHERE (u.tenant_id,u.product_id,u.branch_id)=(s.tenant_id,s.product_id,s.branch_id) AND ${unitMatch}))
    GROUP BY p.id`;

function records(movement) {
    const time = movement ? "m.created_at" : "u.received_at";
    const projection = movement ? `
        m.id,m.inventory_unit_id AS "unitId",m.movement_type AS "movementType",
        m.from_branch_id AS "fromBranchId",m.to_branch_id AS "toBranchId",
        m.previous_status AS "previousStatus",m.new_status AS "newStatus",m.reference_type AS "referenceType",
        m.reference_id AS "referenceId",m.performed_by AS "performedBy",m.created_at AS "createdAt"`
        : `u.id,u.status,(u.status='AVAILABLE' AND c.inventory_unit_id IS NOT NULL) AS "pendingReturn",
        (u.status='AVAILABLE' AND c.inventory_unit_id IS NULL AND u.branch_id=u.origin_branch_id) AS "returnable",u.received_at AS "receivedAt",u.purchase_id AS "purchaseId",
        u.purchase_item_id AS "purchaseItemId",u.source_type AS "sourceType",u.origin_branch_id AS "originBranchId",
        u.created_at AS "createdAt",u.updated_at AS "updatedAt",ids."serialNumber",ids.imeis`;
    const join = movement ? "JOIN inventory_movements m ON (m.tenant_id,m.inventory_unit_id)=(u.tenant_id,u.id)"
        : `LEFT JOIN purchase_return_unit_claims c ON c.tenant_id=u.tenant_id AND c.inventory_unit_id=u.id
           CROSS JOIN LATERAL (SELECT max(identifier_value) FILTER(WHERE identifier_type='SERIAL') AS "serialNumber",
            coalesce(json_agg(identifier_value ORDER BY identifier_value) FILTER(WHERE identifier_type='IMEI'),'[]') AS imeis
            FROM inventory_unit_identifiers WHERE tenant_id=u.tenant_id AND inventory_unit_id=u.id) ids`;
    return `SELECT ${projection},p.id AS "productId",p.name,p.company,p.model,b.id AS "branchId",b.branch_name AS "branchName"
        FROM inventory_units u ${join}
        JOIN products p ON (p.tenant_id,p.id)=(u.tenant_id,u.product_id)
        JOIN branches b ON (b.tenant_id,b.id)=(u.tenant_id,${movement ? "coalesce(m.to_branch_id,m.from_branch_id)" : "u.branch_id"})
        WHERE u.tenant_id=$1 AND ($2::uuid IS NULL OR b.id=$2 ${movement ? "OR m.from_branch_id=$2" : ""}) AND ($3::uuid IS NULL OR p.id=$3)
        AND ($4='' OR ${productMatch} OR ${unitMatch}) AND ($5::uuid IS NULL OR u.id=$5)
        AND ($8::text IS NULL OR ${movement ? "m.movement_type" : "CASE WHEN u.status='AVAILABLE' AND c.inventory_unit_id IS NOT NULL THEN NULL ELSE u.status END"}=$8)
        AND ($9::date IS NULL OR ${time} >= $9::date::timestamp AT TIME ZONE 'UTC')
        AND ($10::date IS NULL OR ${time} < ($10::date+1)::timestamp AT TIME ZONE 'UTC')`;
}

export class PostgresInventoryRepository extends IInventoryRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async lockCostScope(actor, client, purpose = "cost") {
        const editing = purpose === "draftEdit";
        const quotation = editing || purpose === "quotation";
        if (actor.role !== "MANAGER" && !(quotation && actor.role === "DATA_OPERATOR")) return false;
        const tenant = await client.query("SELECT status,deleted_at FROM tenants WHERE id=$1 FOR UPDATE",
            [actor.tenantId]);
        const branch = await client.query(`SELECT status,deleted_at FROM branches
            WHERE tenant_id=$1 AND id=$2 FOR SHARE`, [actor.tenantId, actor.branchId]);
        if (!["active","trial"].includes(tenant.rows[0]?.status) || tenant.rows[0].deleted_at
            || branch.rows[0]?.status !== "active" || branch.rows[0].deleted_at) return false;

        const result = await client.query(`SELECT 1 ${authenticationContext}
            AND u.id=$1 AND u.tenant_id=$2 AND r.name=$5 AND NOT u.must_change_password
            AND e.id=$3 AND e.branch_id=$4
            AND EXISTS(SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                WHERE rp.role_id=r.id AND p.code='inventory:view' FOR SHARE OF rp)
            AND EXISTS(SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                WHERE rp.role_id=r.id AND p.code=$6 FOR SHARE OF rp)
            FOR SHARE OF u`, [actor.id, actor.tenantId, actor.employeeId, actor.branchId, actor.role,
                editing ? "sale_draft:update" : quotation ? "sale_draft:create" : "purchase:view"]);
        return result.rowCount === 1;
    }

    async unitCosts(actor, ids, client, draftId = null) {
        // Ordinary cost reads remain independent of the commercial draft schema.
        const params = [actor.tenantId, actor.branchId, ids];
        const ownReservation = draftId ? `
                    OR (u.status='RESERVED' AND EXISTS (
                        SELECT FROM sale_draft_items d
                        WHERE d.tenant_id=u.tenant_id AND d.draft_id=$4
                            AND d.inventory_unit_id=u.id AND d.product_id=u.product_id))` : "";
        if (draftId) params.push(draftId);
        // Current location controls access. Purchase provenance follows the original branch.
        const result = await client.query(`SELECT u.id AS "inventoryUnitId", u.product_id AS "productId",
            u.origin_branch_id AS "originBranchId", cost.purchase_id AS "purchaseId",
            cost.id AS "purchaseItemId", cost.unit_cost::text AS "unitCost"
            FROM inventory_units u
            JOIN products product ON product.tenant_id=u.tenant_id AND product.id=u.product_id AND product.is_active
            LEFT JOIN LATERAL (
                SELECT i.id,i.purchase_id,i.unit_cost FROM purchase_items i
                JOIN purchases p ON p.tenant_id=i.tenant_id AND p.id=i.purchase_id
                WHERE i.tenant_id=u.tenant_id AND i.id=u.purchase_item_id AND i.purchase_id=u.purchase_id
                    AND i.product_id=u.product_id AND i.quantity=u.purchased_quantity
                    AND p.branch_id=u.origin_branch_id AND p.status='received' AND p.received_at IS NOT NULL
                FOR SHARE OF i,p
            ) cost ON true
            WHERE u.tenant_id=$1 AND u.branch_id=$2 AND u.id=ANY($3::uuid[])
                AND u.source_type='PURCHASE' AND (u.status='AVAILABLE'
                    ${ownReservation})
                AND EXISTS (SELECT FROM inventory_unit_identifiers s WHERE s.tenant_id=u.tenant_id
                    AND s.inventory_unit_id=u.id AND s.identifier_type='SERIAL')
                AND NOT EXISTS (SELECT FROM purchase_return_unit_claims c WHERE c.tenant_id=u.tenant_id
                    AND c.inventory_unit_id=u.id)
            ORDER BY u.id FOR SHARE OF u,product`, params);
        return result.rows;
    }

    async applyTransfer(actor,doc,units,status,client) {
        if (status==="RESERVED") {
            const products=await client.query(`SELECT id FROM products WHERE tenant_id=$1 AND id=ANY($2::uuid[])
                AND is_active ORDER BY id FOR SHARE`,[actor.tenantId,doc.items.map(i=>i.productId)]);
            check(products.rowCount===doc.items.length,409,"Transfer product unavailable");
        }
        const ids=units.map(u=>u.inventoryUnitId);
        const expected={RESERVED:"AVAILABLE",RELEASED:"RESERVED",IN_TRANSIT:"RESERVED",RECEIVED:"IN_TRANSIT"}[status];
        const locked=await client.query(`SELECT u.id FROM inventory_units u
            WHERE u.tenant_id=$1 AND u.branch_id=$2 AND u.id=ANY($3::uuid[]) AND u.status=$4
            AND NOT EXISTS(SELECT FROM purchase_return_unit_claims c WHERE c.tenant_id=u.tenant_id AND c.inventory_unit_id=u.id)
            ORDER BY u.id FOR UPDATE OF u`,[actor.tenantId,doc.sourceBranchId,ids,expected]);
        check(ids.length && locked.rowCount===ids.length,409,"Unavailable transfer units");
        const selected=new Map(units.map(u=>[u.inventoryUnitId,u]));
        for (const {id} of locked.rows) {
            const unit=selected.get(id);
            const args=[actor.tenantId,doc.id,id];
            const result=status==="RESERVED"
                ?await client.query(`INSERT INTO stock_transfer_units(tenant_id,stock_transfer_id,inventory_unit_id,stock_transfer_item_id)
                    VALUES($1,$2,$3,$4)`,[...args,unit.transferItemId])
                :await client.query(`UPDATE stock_transfer_units SET status=$4 WHERE tenant_id=$1 AND stock_transfer_id=$2
                    AND inventory_unit_id=$3 AND status=$5`,[...args,unit.disposition??status,expected]);
            check(result.rowCount===1,409,"Transfer assignment changed");
        }
    }

    async returnUnits(actor,doc,client) {
        const result=await client.query(`UPDATE inventory_units u SET status='RETURNED_TO_VENDOR',updated_at=clock_timestamp()
            FROM purchase_return_unit_claims c JOIN purchase_returns r ON r.tenant_id=c.tenant_id AND r.id=c.purchase_return_id
            WHERE u.tenant_id=$1 AND u.branch_id=$2 AND u.origin_branch_id=$2 AND u.purchase_id=$3 AND u.status='AVAILABLE'
            AND c.tenant_id=u.tenant_id AND c.inventory_unit_id=u.id AND r.id=$4 AND r.status='approved'
            AND r.approved_by=$5 AND r.branch_id=u.branch_id AND r.purchase_id=u.purchase_id`,
            [actor.tenantId,actor.branchId,doc.purchaseId,doc.id,actor.id]);
        return result.rowCount;
    }

    async allowed(actor, client = this.pool) {
        const result = await client.query(`SELECT 1 ${authenticationContext}
            AND u.id=$1 AND u.tenant_id=$2 AND r.name=$3 AND NOT u.must_change_password
            AND e.branch_id IS NOT DISTINCT FROM $4::uuid
            AND EXISTS(SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                WHERE rp.role_id=r.id AND p.code='inventory:view')`,
            [actor.id,actor.tenantId,actor.role,actor.branchId ?? null]);
        return result.rowCount === 1;
    }

    async read(tenant, kind, f) {
        const movement = ["history","movements"].includes(kind);
        const aggregate = kind === "summary";
        const order = aggregate ? 'name,"productId"' : movement ? '"createdAt" DESC,id' : '"receivedAt" DESC,id';
        const args = [tenant,f.branch,f.product,f.q,f.unit,f.limit,f.offset];
        if (!aggregate) args.push(f.movementType ?? f.status,f.fromDate,f.toDate);
        const { rows } = await this.pool.query(`
            WITH matches AS (${aggregate ? summary : records(movement)})
            SELECT ($2::uuid IS NULL OR EXISTS(SELECT FROM branches WHERE tenant_id=$1 AND id=$2))
                AND ($3::uuid IS NULL OR EXISTS(SELECT FROM products WHERE tenant_id=$1 AND id=$3))
                AND ($5::uuid IS NULL OR EXISTS(SELECT FROM inventory_units WHERE tenant_id=$1 AND id=$5)) AS visible,
                (SELECT count(*)::int FROM matches) AS total,
                coalesce((SELECT json_agg(page ORDER BY ${order}) FROM
                    (SELECT * FROM matches ORDER BY ${order} LIMIT $6 OFFSET $7) page),'[]') AS data`, args);
        return rows[0];
    }

    async canReceive(actor, batch, client) {
        if (actor.role === "OWNER") return this.allowed(actor, client);
        if (actor.role !== "MANAGER" || actor.branchId !== batch.branch) return false;
        const result = await client.query(`SELECT 1 ${authenticationContext}
            AND u.id=$1 AND u.tenant_id=$2 AND r.name='MANAGER' AND NOT u.must_change_password
            AND e.branch_id=$3 AND e.id=$4
            AND EXISTS(SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                WHERE rp.role_id=r.id AND p.code='purchase:approve')
            AND EXISTS(SELECT FROM purchases x WHERE x.tenant_id=u.tenant_id AND x.branch_id=e.branch_id
                AND x.id=$5 AND x.status='approved' AND x.manager_id=e.id AND x.approved_by=u.id)`,
            [actor.id,actor.tenantId,batch.branch,actor.employeeId,batch.purchase]);
        return result.rowCount === 1;
    }

    async lockReceipt(tenant, batch, client) {
        const { branch, purchase, units } = batch;
        const one = async (sql, args) => (await client.query(sql, args)).rows[0];
        const t = await one("SELECT status,deleted_at FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
        check(t && !t.deleted_at && ["active","trial"].includes(t.status),403,"Tenant unavailable");
        const b = await one("SELECT status,deleted_at FROM branches WHERE tenant_id=$1 AND id=$2 FOR SHARE",
            [tenant,branch]);
        check(b && !b.deleted_at && b.status === "active",409,"Branch unavailable");
        const p = await one("SELECT status FROM purchases WHERE tenant_id=$1 AND id=$2 AND branch_id=$3 FOR SHARE",
            [tenant,purchase,branch]);
        check(p?.status === "approved",409,"Approved purchase required");
        const items = await client.query(`SELECT id,product_id,quantity FROM purchase_items
            WHERE tenant_id=$1 AND purchase_id=$2 AND id=ANY($3::uuid[]) ORDER BY id FOR SHARE`,
            [tenant,purchase,units.map(u => u.item)]);
        const products = await client.query(`SELECT id,is_active FROM products
            WHERE tenant_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR SHARE`,
            [tenant,items.rows.map(i => i.product_id)]);
        check(products.rows.every(p => p.is_active),409,"Inactive product");
        const lines = new Map(items.rows.map(i => [i.id,{ ...i, position: 0 }]));
        const used = await client.query(`SELECT purchase_item_id,max(line_position) AS position FROM inventory_units
            WHERE tenant_id=$1 AND purchase_id=$2 GROUP BY purchase_item_id`,[tenant,purchase]);
        for (const row of used.rows) {
            if (lines.has(row.purchase_item_id)) lines.get(row.purchase_item_id).position = row.position;
        }
        return lines;
    }

    async insert(actor, batch, unit, client) {
        const tenant = actor.tenantId;
        try {
            const { rows: [row] } = await client.query(`INSERT INTO inventory_units(tenant_id,branch_id,
                origin_branch_id,product_id,source_type,purchase_id,purchase_item_id,purchased_quantity,line_position,created_by)
                VALUES($1,$2,$2,$3,'PURCHASE',$4,$5,$6,$7,$8) RETURNING id`,
                [tenant,batch.branch,unit.product,batch.purchase,unit.item,unit.quantity,unit.position,actor.id]);
            await client.query(`INSERT INTO inventory_unit_identifiers(tenant_id,inventory_unit_id,identifier_type,identifier_value)
                SELECT $1::uuid,$2::uuid,CASE WHEN ord=1 THEN 'SERIAL' ELSE 'IMEI' END,value
                FROM unnest($3::text[]) WITH ORDINALITY AS ids(value,ord)`,[tenant,row.id,[unit.serial,...unit.imeis]]);
            const stock = await client.query(`SELECT quantity FROM branch_inventory
                WHERE tenant_id=$1 AND branch_id=$2 AND product_id=$3`,[tenant,batch.branch,unit.product]);
            return { id: row.id, quantity: stock.rows[0].quantity };
        } catch (error) {
            check(error.code !== "23505",409,"Identifier or purchase position already registered");
            throw error;
        }
    }
}
