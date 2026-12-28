import IDesignationRepository from "../../domain/repositories/IDesignationRepository.js";
import { check } from "../../domain/entities/Designation.js";

const visibility = "tenant_id = $1 AND ($2::boolean OR branch_id IS NULL OR branch_id = $3)";
const scope = actor => [actor.tenantId, actor.owner, actor.branchId];

export default class PostgresDesignationRepository extends IDesignationRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async actor(user, action, client, resource = "designation") {
        const { rows } = await client.query(`
            SELECT u.id, u.tenant_id AS "tenantId", u.employee_id, r.name = 'OWNER' AS owner, r.name = 'DATA_OPERATOR' AS operator
            FROM users u JOIN roles r ON r.id = u.role_id
            JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions p ON p.id = rp.permission_id
            JOIN tenants t ON t.id = u.tenant_id
            WHERE u.id = $1 AND u.tenant_id = $2 AND u.status = 'active' AND u.deleted_at IS NULL
              AND t.deleted_at IS NULL AND t.status IN ('active','trial') AND p.code = $3
              AND ((u.account_type = 'tenant_owner' AND r.name = 'OWNER')
                OR (u.account_type = 'tenant_manager' AND r.name = 'MANAGER')
                OR (u.account_type = 'tenant_user' AND r.name = 'DATA_OPERATOR'
                    AND p.code IN ('attendance-policy:view','holiday:view',
                        'commercial-pricing:view','installment-duration:view')))
            FOR SHARE OF u, rp, t`, [user.id, user.tenantId, resource + ":" + action]);
        const actor = rows[0];
        check(actor, 403, "Access denied");
        actor.branchId = null;
        if (!actor.owner) {
            const employee = await client.query(`
                SELECT branch_id FROM employees WHERE tenant_id = $1 AND id = $2
                AND role = $3 AND employment_status = 'active' FOR SHARE`,
                [actor.tenantId, actor.employee_id, actor.operator ? "operator" : "manager"]);
            check(employee.rowCount, 403, "Active employee required");
            actor.branchId = employee.rows[0].branch_id;
            if (actor.branchId) await this.requireBranch(actor.tenantId, actor.branchId, client);
        }
        return actor;
    }

    async requireBranch(tenantId, branchId, client = this.pool) {
        const result = await client.query(`
            SELECT id FROM branches WHERE tenant_id = $1 AND id = $2
            AND status = 'active' AND deleted_at IS NULL FOR SHARE`, [tenantId, branchId]);
        check(result.rowCount, 404, "Branch unavailable");
    }

    async list(actor, f, client) {
        const { rows } = await client.query(`
            SELECT * FROM employee_designations WHERE ${visibility}
              AND ($4::uuid IS NULL OR branch_id = $4)
              AND ($5::boolean IS NULL OR is_active = $5)
              AND strpos(lower(name),lower($6)) > 0
              AND CASE $7::text WHEN 'tenant' THEN branch_id IS NULL WHEN 'branch' THEN branch_id IS NOT NULL
                  WHEN 'system' THEN is_system WHEN 'custom' THEN NOT is_system ELSE true END
            ORDER BY lower(name),id LIMIT $8 OFFSET $9`,
            [...scope(actor), f.branchId, f.active, f.search, f.scope, f.limit, (f.page - 1) * f.limit]);
        return rows;
    }

    async find(actor, id, client = this.pool, lock = false) {
        const { rows } = await client.query(`
            SELECT * FROM employee_designations WHERE ${visibility} AND id = $4
            ${lock ? "FOR UPDATE" : ""}`, [...scope(actor), id]);
        check(rows.length, 404, "Designation not found");
        return rows[0];
    }

    async create(actor, branchId, name, client) {
        const { rows } = await client.query(`
            INSERT INTO employee_designations(tenant_id,branch_id,name,created_by)
            SELECT $1,$4,$5,$6 WHERE $2::boolean OR $3::uuid = $4::uuid RETURNING *`,
            [...scope(actor), branchId, name, actor.id]);
        check(rows.length, 403, "Branch required");
        return rows[0];
    }

    async change(actor, row, name, active, client) {
        const { rows } = await client.query(`
            UPDATE employee_designations SET name = $5, is_active = $6, updated_at = clock_timestamp()
            WHERE tenant_id = $1 AND ($2::boolean OR branch_id = $3) AND id = $4 AND NOT is_system
            RETURNING *`, [...scope(actor), row.id, name, active]);
        check(rows.length, 403, "Designation is protected");
        return rows[0];
    }

    async owners(tenantId, client) {
        const { rows } = await client.query(`
            SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
            WHERE u.tenant_id = $1 AND u.account_type = 'tenant_owner' AND r.name = 'OWNER'
            AND u.status = 'active' AND u.deleted_at IS NULL FOR SHARE OF u`, [tenantId]);
        return rows.map(row => row.id);
    }

    async applicable(tenantId, branchId, id, client = this.pool) {
        const { rows } = await client.query(`
            SELECT * FROM employee_designations WHERE tenant_id = $1 AND is_active
            AND (branch_id IS NULL OR branch_id = $2) AND ($3::uuid IS NULL OR id = $3)
            ORDER BY name,id FOR SHARE`, [tenantId, branchId, id]);
        return rows;
    }

    async system(tenantId, code, client = this.pool) {
        const { rows } = await client.query(`
            SELECT * FROM employee_designations WHERE tenant_id = $1 AND is_system
            AND system_code = $2 AND is_active FOR SHARE`, [tenantId, code]);
        return rows[0];
    }
}
