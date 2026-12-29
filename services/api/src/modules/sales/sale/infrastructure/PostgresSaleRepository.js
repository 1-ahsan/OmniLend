import { ISaleRepository } from "../domain/ISaleRepository.js";
import { check } from "../../../identity/person/domain/Person.js";

const eligible = `FROM employees e JOIN employee_designations d
    ON (d.tenant_id,d.id)=(e.tenant_id,e.designation_id)
    WHERE e.tenant_id=$1 AND e.branch_id=$2 AND e.employment_status='active'
    AND e.role='agent' AND d.is_system AND d.is_active AND d.system_code='RECOVERY_AGENT'`;

const header = `id,referring_employee_id AS "referringEmployeeId",
            (SELECT recovery_agent_id FROM sale_recovery_assignments a
             WHERE (a.tenant_id,a.sale_id)=(sales.tenant_id,sales.id)
             ORDER BY revision DESC LIMIT 1) AS "recoveryAgentId",
            coalesce((SELECT max(revision) FROM sale_recovery_assignments a
             WHERE (a.tenant_id,a.sale_id)=(sales.tenant_id,sales.id)),0) AS "recoveryAssignmentRevision",branch_id AS "branchId",customer_id AS "customerId",
            tenant_id AS "tenantId",source_draft_id AS "sourceDraftId",status,sale_mode AS mode,
            delivered_at AS "deliveredAt",delivered_by AS "deliveredBy",
            sale_date AS "approvedAt",total_amount::text AS "totalAmount",repayment_months AS months,
            down_payment_due::text AS "downPaymentDue",policy_snapshot AS "policySnapshot",
            cancellation_reason AS "cancellationReason",cancelled_at AS "cancelledAt"`;

export class PostgresSaleRepository extends ISaleRepository {
    constructor(actor, client) {
        super();
        this.client = client;
        this.scope = [actor.tenantId, actor.branchId];
        this.actor = actor;
    }

    async lockScope(active,branchId=this.actor.branchId) {
        const tenant = (await this.client.query("SELECT status,deleted_at FROM tenants WHERE id=$1 FOR UPDATE",
            [this.actor.tenantId])).rows[0];
        const branches = await this.client.query(`SELECT status,deleted_at FROM branches
            WHERE tenant_id=$1 AND ($2::uuid IS NULL OR id=$2) ORDER BY id FOR SHARE`,[this.actor.tenantId,branchId]);
        check(tenant && !tenant.deleted_at && ["active","trial"].includes(tenant.status),403,"Tenant unavailable");
        if (this.actor.role==="OWNER") {
            check(!branchId || branches.rowCount===1,404,"Branch unavailable");
            return;
        }
        const branch = branches.rows[0];
        check(branch && !branch.deleted_at && (!active || branch.status==="active"),403,"Sale scope unavailable");
    }

    async readHeaders(filters,id,after) {
        const {branch,limit,offset,lifecycle,overdue} = filters;
        const params = [this.actor.tenantId,branch,id ?? null];
        let where = "tenant_id=$1 AND ($2::uuid IS NULL OR branch_id=$2) AND ($3::uuid IS NULL OR id=$3) AND source_draft_id IS NOT NULL";
        if (lifecycle==="cancelled") where+=" AND status='cancelled'";
        else if (lifecycle || overdue===true) where+=" AND status<>'cancelled'";
        if (lifecycle==="awaiting_delivery") where+=" AND delivered_at IS NULL";
        if (lifecycle==="awaiting_payment") where+=" AND down_payment_due>0";
        if (lifecycle==="overdue" || overdue===true || lifecycle==="active_repayment") where+=" AND delivered_at IS NOT NULL";
        const derived = lifecycle!==undefined || overdue!==undefined;
        let total;
        if (!derived && !id) {
            total=Number((await this.client.query("SELECT count(*) FROM sales WHERE "+where,params)).rows[0].count);
        }
        const result = await this.client.query(`SELECT ${header},sale_date::text AS cursor
            FROM sales WHERE ${where} AND ($4::timestamptz IS NULL OR (sale_date,id)<($4,$5::uuid))
            ORDER BY sale_date DESC,id DESC LIMIT $6 OFFSET $7`,
            [...params,after?.cursor,after?.id,derived ? 100 : limit,derived ? 0 : offset]);
        return {sales:result.rows,total};
    }

    async schedules(ids) {
        const groups = new Map(ids.map(id=>[id,[]]));
        const {rows} = await this.client.query(`SELECT i.id,i.sale_id AS "saleId",
            i.installment_no AS "installmentNo",i.due_date::text AS "dueDate",i.amount::text,i.status
            FROM sale_installments i JOIN sales s ON (s.tenant_id,s.id)=(i.tenant_id,i.sale_id)
            WHERE s.tenant_id=$1 AND ($2::uuid IS NULL OR s.branch_id=$2) AND i.sale_id=ANY($3::uuid[])
            ORDER BY i.sale_id,i.installment_no`,[...this.scope,ids]);
        for (const {saleId,...line} of rows) groups.get(saleId).push(line);
        return groups;
    }

    async readItems(sale) {
        return (await this.client.query(`SELECT i.product_id AS "productId",i.inventory_unit_id AS "inventoryUnitId",
            i.unit_price::text AS "sellingPrice",i.reservation_released AS released,
            CASE WHEN i.reservation_released THEN NULL WHEN u.branch_id=$2 THEN u.status END AS status
            FROM sale_items i JOIN inventory_units u ON (u.tenant_id,u.id)=(i.tenant_id,i.inventory_unit_id)
            WHERE i.tenant_id=$1 AND i.sale_id=$3 ORDER BY u.id`,
            [this.actor.tenantId,sale.branchId,sale.id])).rows;
    }

    async lockUnits(draftId, count) {
        const result = await this.client.query(`SELECT u.id FROM inventory_units u JOIN sale_draft_items i
            ON (u.tenant_id,u.id,u.product_id)=(i.tenant_id,i.inventory_unit_id,i.product_id)
            WHERE u.tenant_id=$1 AND u.branch_id=$2 AND i.draft_id=$3 AND u.status='RESERVED'
            ORDER BY u.id FOR UPDATE OF u`,[...this.scope,draftId]);
        check(result.rowCount===count,409,"Draft reservation unavailable");
    }

    async agents(limit,offset) {
        return (await this.client.query(`SELECT e.id,e.name ${eligible}
            ORDER BY e.name,e.id LIMIT $3 OFFSET $4`,[...this.scope,limit,offset])).rows;
    }

    async validateAgent(id) {
        const result=await this.client.query(`SELECT e.id ${eligible} AND e.id=$3 FOR SHARE`,[...this.scope,id]);
        check(result.rowCount,404,"Recovery agent unavailable");
    }

    async validateReferrer(id) {
        const result=await this.client.query(`SELECT id FROM employees WHERE tenant_id=$1
            AND id=$2 AND employment_status='active' FOR SHARE`,[this.actor.tenantId,id]);
        check(result.rowCount,404,"Referrer unavailable");
    }

    async assign(saleId,agentId,revision,reason=null) {
        await this.client.query(`INSERT INTO sale_recovery_assignments
            (tenant_id,sale_id,recovery_agent_id,revision,assigned_by,reason)
            VALUES ($1,$2,$3,$4,$5,$6)`,[this.actor.tenantId,saleId,agentId,revision,this.actor.id,reason]);
    }

    async insert(id,draft,customerId,quote,snapshot,referrer) {
        const result = await this.client.query(`INSERT INTO sales(tenant_id,branch_id,id,source_draft_id,
            source_version,customer_id,operator_id,manager_id,total_amount,status,sale_mode,
            repayment_months,down_payment_due,policy_snapshot,referring_employee_id)
            SELECT $1,$2,$3,$4,$5,$6,u.employee_id,$7,$8,'approved',$9,$10,$11,$12,$14
            FROM users u WHERE u.tenant_id=$1 AND u.id=$13 AND u.employee_id IS NOT NULL`,
            [...this.scope,id,draft.id,draft.version,customerId,this.actor.employeeId,quote.sellingPrice,
                quote.mode,quote.months,quote.downPayment ?? quote.sellingPrice,snapshot,draft.createdBy,referrer]);
        check(result.rowCount===1,409,"Draft creator unavailable");
        const lines = await this.client.query(`INSERT INTO sale_items(tenant_id,sale_id,product_id,inventory_unit_id,unit_price)
            SELECT tenant_id,$2,product_id,inventory_unit_id,selling_price FROM sale_draft_items
            WHERE tenant_id=$1 AND draft_id=$3 ORDER BY position`,[this.actor.tenantId,id,draft.id]);
        check(lines.rowCount===quote.items.length,409,"Incomplete sale");
        const consumed = await this.client.query(`DELETE FROM sale_drafts
            WHERE tenant_id=$1 AND branch_id=$2 AND id=$3 AND version=$4`,[...this.scope,draft.id,draft.version]);
        check(consumed.rowCount===1,409,"Draft changed");
    }

    async lock(id) {
        const params = [...this.scope,id];
        const sale = (await this.client.query(`SELECT ${header} FROM sales WHERE tenant_id=$1 AND branch_id=$2 AND id=$3 AND source_draft_id IS NOT NULL
            FOR UPDATE`,params)).rows[0];
        check(sale,404,"Sale unavailable");
        sale.items = (await this.client.query(`SELECT i.product_id AS "productId",i.inventory_unit_id AS "inventoryUnitId",
            i.unit_price::text AS "sellingPrice",i.reservation_released AS released,
            CASE WHEN i.reservation_released THEN NULL WHEN u.branch_id=$2 THEN u.status END AS status
            FROM sale_items i JOIN inventory_units u ON (u.tenant_id,u.id)=(i.tenant_id,i.inventory_unit_id)
            WHERE i.tenant_id=$1 AND i.sale_id=$3
            ORDER BY u.id FOR UPDATE OF u`,params)).rows;
        check(sale.items.length && sale.items.every(i=>i.released || i.status),409,"Missing sale inventory");
        return sale;
    }

    async deliveryForKey(hash) {
        const result = await this.client.query(`SELECT id FROM sales
            WHERE tenant_id=$1 AND delivered_by=$2 AND delivery_key_hash=$3`,
            [this.actor.tenantId,this.actor.id,hash]);
        return result.rows[0]?.id;
    }

    async issue(id,hash,ranges) {
        const params = [...this.scope,id];
        const result = await this.client.query(`UPDATE sales SET delivered_at=clock_timestamp(),
            delivered_by=$4,delivery_key_hash=$5 WHERE tenant_id=$1 AND branch_id=$2 AND id=$3
            AND status='approved' AND delivered_at IS NULL`,[...params,this.actor.id,hash]);
        check(result.rowCount===1,409,"Sale already delivered or cancelled");
        // Expand at most two reconciled price ranges, using the database delivery instant.
        for (const {fromMonth,toMonth,amount} of ranges) {
            const inserted = await this.client.query(`INSERT INTO sale_installments
                (tenant_id,sale_id,installment_no,due_date,amount)
                SELECT s.tenant_id,s.id,n,sale_due_date(s.delivered_at,n,
                    (s.policy_snapshot#>>'{approval,dueDay}')::int),$6
                FROM sales s CROSS JOIN generate_series($4::int,$5::int) n
                WHERE s.tenant_id=$1 AND s.branch_id=$2 AND s.id=$3`,[...params,fromMonth,toMonth,amount]);
            check(inserted.rowCount===toMonth-fromMonth+1,409,"Incomplete installment schedule");
        }
    }

    async applyProgress(id,lines) {
        if (!lines.length) return;
        const result=await this.client.query(`UPDATE sale_installments i SET status=x.status
            FROM sales s,jsonb_to_recordset($4::jsonb) x(id uuid,status text)
            WHERE s.tenant_id=$1 AND s.branch_id=$2 AND s.id=$3
                AND (i.tenant_id,i.sale_id)=(s.tenant_id,s.id) AND i.id=x.id AND i.status<>'cancelled'`,
            [...this.scope,id,JSON.stringify(lines)]);
        check(result.rowCount===lines.length,409,"Installment mismatch");
    }

    async cancel(id,reason) {
        const changed = await this.client.query(`UPDATE sales SET status='cancelled',cancelled_at=clock_timestamp(),
            cancelled_by=$4,cancellation_reason=$5 WHERE tenant_id=$1 AND branch_id=$2 AND id=$3
            AND status='approved'`,[...this.scope,id,this.actor.id,reason]);
        check(changed.rowCount===1,409,"Sale cannot be cancelled");
    }

    async settle(id,status) {
        const result = await this.client.query(`UPDATE sales SET status=$4 WHERE tenant_id=$1 AND branch_id=$2
            AND id=$3 AND status IN ('approved','completed')`,[...this.scope,id,status]);
        check(result.rowCount===1,409,"Sale cannot be reconciled");
    }

    async owners() {
        return (await this.client.query(`SELECT id FROM users WHERE tenant_id=$1 AND account_type='tenant_owner'
            AND deleted_at IS NULL AND status='active'`,[this.actor.tenantId])).rows.map(row=>row.id);
    }
}
