import { createHash } from "node:crypto";
import IInstallmentPlanRepository from "../../domain/repositories/IInstallmentPlanRepository.js";

function mapPlan(row) {
    if (!row) {
        return null;
    }
    // Preserve PostgreSQL microseconds lost when pg converts updated_at to Date.
    const { revision_time, ...fields } = row;
    const revision = createHash("sha256").update(JSON.stringify([
        row.id, row.product_id, row.name, row.base_amount, row.monthly_installment,
        row.no_of_installments, row.approval_status, revision_time
    ])).digest("hex");
    return Object.fromEntries(Object.entries({ ...fields, revision }).map(([key, value]) =>
        [key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()), value]));
}

export default class PostgresInstallmentPlanRepository extends IInstallmentPlanRepository {
    async actor(tenantId, userId, action, client) {
        const { rows } = await client.query(`
            SELECT u.id AS "userId",
                   u.tenant_id AS "tenantId",
                   LOWER(r.name) AS role,
                   u.employee_id AS "employeeId",
                   EXISTS (
                       SELECT 1 FROM role_permissions rp
                       JOIN permissions p ON p.id = rp.permission_id
                       WHERE rp.role_id = r.id AND p.code = 'installment-plan:approve'
                   ) AS "canApprove",
                   EXISTS (
                       SELECT 1 FROM role_permissions rp
                       JOIN permissions p ON p.id = rp.permission_id
                       WHERE rp.role_id = r.id AND p.code = 'installment-plan:reject'
                   ) AS "canReject"
            FROM users u
            JOIN roles r ON r.id = u.role_id
            JOIN role_permissions rp ON rp.role_id = r.id
            JOIN permissions p ON p.id = rp.permission_id
            WHERE u.tenant_id = $1 AND u.id = $2 AND u.status = 'active'
              AND u.deleted_at IS NULL AND p.code = $3
            FOR SHARE OF u, rp`, [tenantId, userId, "installment-plan:" + action]);
        const actor = rows[0];
        if (!actor || actor.role === "owner") {
            return actor;
        }

        const branch = await client.query(`
            SELECT b.id FROM employees e JOIN branches b
              ON b.tenant_id = e.tenant_id AND b.id = e.branch_id
            WHERE e.tenant_id = $1 AND e.id = $2 AND e.employment_status = 'active'
              AND b.status = 'active' AND b.deleted_at IS NULL
            FOR SHARE OF e, b`, [tenantId, actor.employeeId]);
        return { ...actor, branchId: branch.rows[0]?.id };
    }

    async listPending(actor, client, pagination) {
        const offset = pagination ? (pagination.page - 1) * pagination.limit : 0;
        const { rows } = await client.query(`
            WITH pending AS (
                SELECT i.*, p.name AS product_name FROM installment_plans i
                JOIN products p ON p.tenant_id = i.tenant_id AND p.id = i.product_id
                WHERE i.tenant_id = $1 AND i.created_branch_id = $2 AND i.approval_status = 'pending'
            ), page AS (
                SELECT * FROM pending ORDER BY updated_at, id LIMIT $3 OFFSET $4
            )
            SELECT counts.total, i.id, i.name, i.product_id, i.product_name,
                   i.base_amount, i.monthly_installment, i.no_of_installments,
                   i.approval_status, i.created_by_user_id, e.name AS created_by_full_name,
                   i.created_at, i.updated_at, EXTRACT(EPOCH FROM i.updated_at)::text AS revision_time
            FROM (SELECT count(*)::int AS total FROM pending) counts
            LEFT JOIN page i ON true
            LEFT JOIN users u ON u.tenant_id = i.tenant_id AND u.id = i.created_by_user_id
            LEFT JOIN employees e ON e.tenant_id = u.tenant_id AND e.id = u.employee_id
            ORDER BY i.updated_at ASC, i.id ASC`, [actor.tenantId, actor.branchId, pagination?.limit, offset]);
        return { totalPending: rows[0].total, plans: rows.filter(row => row.id).map(({ total, ...plan }) => mapPlan(plan)) };
    }

    async list(productId, actor, client) {
        const { rows } = await client.query(`
            SELECT *, EXTRACT(EPOCH FROM updated_at)::text AS revision_time FROM installment_plans WHERE tenant_id = $1 AND product_id = $2
              AND ($3 OR approval_status = 'approved' OR created_branch_id = $4)
            ORDER BY created_at DESC, id`,
            [actor.tenantId, productId, actor.role === "owner", actor.branchId]);
        return rows.map(mapPlan);
    }

    async find(id, tenantId, client, lock = false) {
        const { rows } = await client.query(`
            SELECT *, EXTRACT(EPOCH FROM updated_at)::text AS revision_time FROM installment_plans WHERE id = $1 AND tenant_id = $2
            ${lock ? "FOR UPDATE" : ""}`, [id, tenantId]);
        return mapPlan(rows[0]);
    }

    async used(plan, client) {
        const { rows } = await client.query(`
            SELECT 1 FROM sale_items WHERE tenant_id = $1 AND product_id = $2
              AND installment_plan_id = $3 LIMIT 1`, [plan.tenantId, plan.productId, plan.id]);
        return rows.length > 0;
    }

    async create(productId, actor, data, client) {
        const { rows } = await client.query(`
            INSERT INTO installment_plans (tenant_id, product_id, created_by_user_id,
                created_branch_id, name, base_amount, monthly_installment, no_of_installments)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING *, EXTRACT(EPOCH FROM updated_at)::text AS revision_time`,
            [actor.tenantId, productId, actor.userId, actor.branchId, data.name,
                data.baseAmount, data.monthlyInstallment, data.noOfInstallments]);
        return mapPlan(rows[0]);
    }

    async update(plan, data, client) {
        const { rows } = await client.query(`
            UPDATE installment_plans
            SET name = $3, base_amount = $4, monthly_installment = $5,
                no_of_installments = $6, approval_status = 'pending', approved_by_user_id = NULL,
                approved_at = NULL, rejection_reason = NULL, updated_at = NOW()
            WHERE tenant_id = $1 AND id = $2 RETURNING *, EXTRACT(EPOCH FROM updated_at)::text AS revision_time`,
            [plan.tenantId, plan.id, data.name, data.baseAmount, data.monthlyInstallment, data.noOfInstallments]);
        return mapPlan(rows[0]);
    }

    async decide(plan, approverId, reason, client) {
        const { rows } = await client.query(`
            UPDATE installment_plans
            SET approval_status = $3::varchar, approved_by_user_id = $4,
                approved_at = CASE WHEN $3 = 'approved' THEN NOW() END,
                rejection_reason = $5, updated_at = NOW()
            WHERE tenant_id = $1 AND id = $2 AND approval_status = 'pending' RETURNING *, EXTRACT(EPOCH FROM updated_at)::text AS revision_time`,
            [plan.tenantId, plan.id, reason ? "rejected" : "approved", approverId, reason]);
        return mapPlan(rows[0]);
    }

    async delete(plan, client) {
        await client.query("DELETE FROM installment_plans WHERE tenant_id = $1 AND id = $2",
            [plan.tenantId, plan.id]);
    }
}
