import IPolicyRepository from "../../domain/repositories/IPolicyRepository.js";
import { check } from "../../domain/entities/Designation.js";

const source = salary => salary ? "salary_policies" : "manager_limit_policies";
const column = salary => salary ? "designation_id" : "branch_id";

export default class PostgresPolicyRepository extends IPolicyRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async lock(tenant, client) {
        const result = await client.query(`
            SELECT id FROM tenants WHERE id=$1 AND deleted_at IS NULL
              AND status IN ('active','trial') FOR UPDATE`, [tenant]);
        return result.rowCount === 1;
    }

    async now(client) {
        return (await client.query("SELECT clock_timestamp()::text AS instant")).rows[0].instant;
    }

    async salary(tenant, designation, at, client = this.pool) {
        const { rows } = await client.query(`
            SELECT p.* FROM tenants t
            LEFT JOIN employee_designations d ON d.tenant_id=t.id AND d.id=$2
            LEFT JOIN LATERAL (
                SELECT s.* FROM salary_policies s WHERE s.tenant_id=t.id
                  AND (s.designation_id=d.id OR s.designation_id IS NULL)
                  AND tstzrange(s.effective_from,s.effective_to,'[)') @> COALESCE($3::timestamptz,statement_timestamp())
                ORDER BY s.designation_id NULLS LAST LIMIT 1
            ) p ON true
            WHERE t.id=$1 AND t.deleted_at IS NULL AND ($2::uuid IS NULL OR d.id IS NOT NULL)`,
            [tenant, designation, at]);
        check(rows.length, 404, "Salary scope not found");
        return rows[0].id ? rows[0] : null;
    }

    async resetSalary(actor, prior, at, mode, client) {
        return this.resetVersions(true, actor, prior, at, mode, client);
    }

    async resetVersions(salary, actor, prior, at, mode, client) {
        const params = [actor.tenantId, prior.id, at, mode];
        const closed = await client.query(`
            UPDATE ${source(salary)} SET original_effective_to=effective_to, effective_to=$3, reset_mode=$4
            WHERE tenant_id=$1 AND id=$2 AND effective_from<$3 AND (effective_to IS NULL OR effective_to>$3)
            RETURNING id`, params);
        check(closed.rowCount, 409, "Only the current policy version can be reset");
        if (mode !== "cancel") return [];
        const { rows } = await client.query(`
            UPDATE ${source(salary)} SET original_effective_to=effective_to, effective_to=effective_from, cancelled_at=$3
            WHERE tenant_id=$1 AND ${column(salary)} IS NOT DISTINCT FROM $2::uuid
              AND effective_from>$3 AND cancelled_at IS NULL RETURNING id`,
            [actor.tenantId, prior[column(salary)], at]);
        return rows.map(row => row.id);
    }

    async managerSalaryViolations(tenant, policy, after, limit, client = this.pool) {
        const { rows } = await client.query(`
            SELECT id, branch_id, salary FROM employees
            WHERE tenant_id=$1 AND role='manager' AND ($2::uuid IS NULL OR id > $2)
              AND ($3::numeric IS NULL OR salary NOT BETWEEN $3::numeric AND $4::numeric)
            ORDER BY id LIMIT $5`, [tenant, after, policy?.min_salary, policy?.max_salary, limit]);
        return rows;
    }

    async hasSalary(tenant, client) {
        return (await client.query("SELECT 1 FROM salary_policies WHERE tenant_id=$1 LIMIT 1", [tenant])).rowCount > 0;
    }

    async limit(tenant, branch, client = this.pool, at = null) {
        const { rows } = await client.query(`
            SELECT * FROM manager_limit_policies WHERE tenant_id=$1
            AND tstzrange(effective_from,effective_to,'[)') @> COALESCE($3::timestamptz,statement_timestamp())
            AND (branch_id=$2 OR branch_id IS NULL) ORDER BY branch_id NULLS LAST LIMIT 1`, [tenant, branch, at]);
        return rows[0] ?? null;
    }

    async exceeded(tenant, branch, maximum, excluded, client) {
        const result = await client.query(`
            SELECT e.branch_id, count(*)::int AS active_count FROM employees e
            WHERE e.tenant_id=$1 AND e.role='manager' AND e.employment_status='active'
              AND e.branch_id IS NOT NULL AND e.id IS DISTINCT FROM $4::uuid
              AND (e.branch_id=$2 OR ($2::uuid IS NULL AND NOT EXISTS (
                  SELECT 1 FROM manager_limit_policies p WHERE p.tenant_id=e.tenant_id
                  AND p.branch_id=e.branch_id AND tstzrange(p.effective_from,p.effective_to,'[)') @> statement_timestamp())))
            GROUP BY e.branch_id HAVING count(*) > $3::int LIMIT 1`, [tenant, branch, maximum, excluded]);
        return result.rows[0] ?? null;
    }

    async read(salary, actor, options, client) {
        const { policyId, scopeId, history, page, limit, defaults } = options;
        const { rows } = await client.query(`
            SELECT p.* ${salary ? ", d.branch_id AS designation_branch" : ""}
            FROM ${source(salary)} p
            ${salary ? "LEFT JOIN employee_designations d ON d.tenant_id=p.tenant_id AND d.id=p.designation_id" : ""}
            WHERE p.tenant_id=$1
              AND ($2::boolean OR (${salary ? "d" : "p"}.branch_id IS NULL OR ${salary ? "d" : "p"}.branch_id=$3))
              ${salary ? "" : `AND ($2 OR p.branch_id IS NOT NULL OR NOT EXISTS (
                  SELECT 1 FROM manager_limit_policies o
                  WHERE o.tenant_id=p.tenant_id AND o.branch_id=$3 AND tstzrange(o.effective_from,o.effective_to,'[)') @> statement_timestamp()))`}
              AND ($4::uuid IS NULL OR p.id=$4)
              AND ($5::uuid IS NULL OR p.${column(salary)}=$5)
              AND (NOT $6::boolean OR p.${column(salary)} IS NULL)
              AND ($7::boolean OR tstzrange(p.effective_from,p.effective_to,'[)') @> statement_timestamp())
            ORDER BY p.effective_from DESC,p.id LIMIT $8 OFFSET $9`,
            [actor.tenantId, actor.owner, actor.branchId, policyId, scopeId, defaults ?? false,
                actor.owner && history, limit, (page - 1) * limit]);
        return rows;
    }

    async close(salary, tenant, policyId, at, client) {
        const result = await client.query(`
            UPDATE ${source(salary)} SET effective_to=$3
            WHERE tenant_id=$1 AND id=$2 AND effective_to IS NULL AND effective_from < $3`,
            [tenant, policyId, at]);
        check(result.rowCount, 409, "Version already superseded or invalid effective date");
    }

    async insert(salary, actor, scopeId, input, at, client) {
        if (salary) {
            const { rows } = await client.query(`
                INSERT INTO salary_policies (tenant_id,created_by,designation_id,effective_from,min_salary,max_salary,effective_to)
                VALUES ($1,$2,$3,$4,$5,$6,(SELECT min(effective_from) FROM salary_policies
                    WHERE tenant_id=$1 AND designation_id IS NOT DISTINCT FROM $3::uuid
                    AND effective_from>$4 AND cancelled_at IS NULL)) RETURNING *`,
                [actor.tenantId, actor.id, scopeId, at, input.minSalary, input.maxSalary]);
            return rows[0];
        }

        const { rows } = await client.query(`
            INSERT INTO manager_limit_policies (tenant_id,created_by,branch_id,effective_from,max_active_managers,effective_to)
            VALUES ($1,$2,$3,$4,$5,(SELECT min(effective_from) FROM manager_limit_policies
                WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $3::uuid
                AND effective_from>$4 AND cancelled_at IS NULL)) RETURNING *`,
            [actor.tenantId, actor.id, scopeId, at, input.maxActiveManagers]);
        return rows[0];
    }

    async recipients(tenant, branch, resource, client) {
        const { rows } = await client.query(`
            SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
            JOIN employees e ON e.tenant_id=u.tenant_id AND e.id=u.employee_id
            LEFT JOIN branches b ON b.tenant_id=e.tenant_id AND b.id=e.branch_id
            WHERE u.tenant_id=$1 AND u.status='active' AND u.deleted_at IS NULL
              AND r.name='MANAGER' AND u.account_type='tenant_manager'
              AND e.employment_status='active' AND e.role='manager'
              AND (e.branch_id IS NULL OR (b.status='active' AND b.deleted_at IS NULL))
              AND ($2::uuid IS NULL OR e.branch_id=$2)
              AND EXISTS (SELECT 1 FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                  WHERE rp.role_id=r.id AND p.code=$3)
              AND ($3 <> 'manager-limit:view' OR $2 IS NOT NULL OR (e.branch_id IS NOT NULL AND NOT EXISTS (
                  SELECT 1 FROM manager_limit_policies p WHERE p.tenant_id=e.tenant_id
                  AND p.branch_id=e.branch_id AND tstzrange(p.effective_from,p.effective_to,'[)') @> statement_timestamp())))
            ORDER BY u.id FOR SHARE OF u,e`, [tenant, branch, resource + ":view"]);
        const ids = rows.map(row => row.id);
        if (resource === "salary-policy" || resource === "manager-limit") {
            const owners = await client.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
                WHERE u.tenant_id=$1 AND u.account_type='tenant_owner' AND r.name='OWNER'
                  AND u.status='active' AND u.deleted_at IS NULL ORDER BY u.id FOR SHARE OF u`, [tenant]);
            ids.push(...owners.rows.map(row => row.id));
        }
        return ids;
    }
}
