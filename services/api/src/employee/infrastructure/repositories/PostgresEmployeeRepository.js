import Employee from "../../domain/entities/Employee.js";
import IEmployeeRepository from "../../domain/repositories/IEmployeeRepository.js";

import { authenticationContext } from "../../../security/authentication/infrastructure/repositories/PostgresAuthRepository.js";

const accountFields = `, account.status AS account_status, account.must_change_password,
    EXISTS (SELECT 1 ${authenticationContext}
        AND u.id=account.id AND u.tenant_id=account.tenant_id
        AND u.employee_id=account.employee_id) AS login_eligible`;

const accountJoin = `LEFT JOIN (users account JOIN roles account_role ON account_role.id=account.role_id)
    ON account.tenant_id=e.tenant_id AND account.employee_id=e.id AND account.deleted_at IS NULL
    AND ((e.role='operator' AND account.account_type='tenant_user' AND account_role.name='DATA_OPERATOR')
      OR (e.role='manager' AND account.account_type='tenant_manager' AND account_role.name='MANAGER'))`;

export default class PostgresEmployeeRepository extends IEmployeeRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async find(actor, employeeId, client = this.pool, lock = false) {
        const details = actor.permission === "employee:view" && !lock;
        const { rows } = await client.query(`
            SELECT e.* ${details ? accountFields : ""} FROM employees e
            ${details ? accountJoin : ""}
            JOIN users u ON u.tenant_id=e.tenant_id AND u.id=$3
            JOIN roles r ON r.id=u.role_id
            WHERE e.tenant_id=$1 AND e.id=$2 AND e.role <> 'owner'
              AND u.status='active' AND u.deleted_at IS NULL AND NOT u.must_change_password
              AND u.token_version=$4
              AND ((u.account_type='tenant_owner' AND r.name='OWNER')
                OR (u.account_type='tenant_manager' AND r.name='MANAGER' AND e.role <> 'manager'
                    AND EXISTS (
                        SELECT 1 FROM employees m JOIN branches b
                            ON b.tenant_id=m.tenant_id AND b.id=m.branch_id
                        WHERE m.tenant_id=e.tenant_id AND m.id=u.employee_id AND m.role='manager'
                          AND m.employment_status='active' AND m.branch_id=e.branch_id
                          AND NOT EXISTS (SELECT FROM employee_transfers x WHERE x.tenant_id=m.tenant_id
                              AND x.employee_id=m.id AND x.status='pending' AND x.effective_at<=clock_timestamp())
                          AND b.status='active' AND b.deleted_at IS NULL)))
            ${lock ? "FOR UPDATE OF e" : ""}`,
            [actor.tenantId, employeeId, actor.id, actor.token_version]);
        return rows[0] ? new Employee(rows[0]) : null;
    }

    async changeBranch(actor, row, previous, reason, client, effectiveAt) {
        // Both periods share one database timestamp, including its microseconds.
        const result = await client.query(`
            WITH closed AS (
                UPDATE employee_branch_history SET effective_to=COALESCE($7::timestamptz,statement_timestamp())
                WHERE tenant_id=$1 AND employee_id=$2 AND branch_id=$3 AND effective_to IS NULL
                RETURNING id
            ), opened AS (
                INSERT INTO employee_branch_history(tenant_id,employee_id,branch_id,effective_from,changed_by,reason)
                SELECT $1,$2,$4,COALESCE($7::timestamptz,statement_timestamp()),$5,$6
                WHERE $4::uuid IS NOT NULL AND ($3::uuid IS NULL OR EXISTS (SELECT FROM closed))
                RETURNING id
            )
            SELECT EXISTS(SELECT FROM closed) AS closed, EXISTS(SELECT FROM opened) AS opened`,
            [actor.tenantId,row.id,previous,row.branch_id,actor.id,reason,effectiveAt]);
        const { closed, opened } = result.rows[0];
        Employee.require(closed === Boolean(previous) && opened === Boolean(row.branch_id),
            "Branch assignment history is inconsistent");
    }

    async recordStatus(actor, row, previous, reason, client) {
        const result = await client.query(`
            INSERT INTO employee_employment_history
                (tenant_id,employee_id,previous_status,new_status,changed_by,reason,effective_at)
            SELECT $1,$2,$3,$4,$5,$6,statement_timestamp()
            WHERE $3::text IS NOT DISTINCT FROM (
                SELECT new_status FROM employee_employment_history WHERE tenant_id=$1 AND employee_id=$2
                ORDER BY effective_at DESC,created_at DESC LIMIT 1
            )`, [actor.tenantId,row.id,previous,row.employment_status,actor.id,reason]);
        Employee.require(result.rowCount, "Employment history is inconsistent");
    }

    async actor(user, permission, client, worker = false) {
        const { rows } = await client.query(`
            SELECT u.id,u.tenant_id AS "tenantId",u.account_type AS "accountType",u.token_version,
                p.code AS permission,r.name='OWNER' AS owner,m.branch_id AS "branchId"
            FROM users u JOIN roles r ON r.id=u.role_id JOIN tenants t ON t.id=u.tenant_id
            JOIN role_permissions rp ON rp.role_id=r.id JOIN permissions p ON p.id=rp.permission_id
            LEFT JOIN employees m ON m.tenant_id=u.tenant_id AND m.id=u.employee_id
            LEFT JOIN branches b ON b.id=m.branch_id AND b.tenant_id=m.tenant_id
            WHERE u.tenant_id=$1 AND u.id=$2 AND u.status='active' AND u.deleted_at IS NULL
              AND t.deleted_at IS NULL AND t.status IN ('active','trial') AND NOT u.must_change_password
              AND p.code=$3 AND ($4 OR u.token_version=$5)
              AND ((u.account_type='tenant_owner' AND r.name='OWNER' AND u.employee_id IS NULL)
                OR (NOT $4 AND u.account_type='tenant_manager' AND r.name='MANAGER' AND m.role='manager'
                    AND m.employment_status='active' AND b.status='active' AND b.deleted_at IS NULL
                    AND NOT EXISTS (SELECT FROM employee_transfers x WHERE x.tenant_id=u.tenant_id
                        AND x.employee_id=m.id AND x.status='pending' AND x.effective_at<=clock_timestamp())))
            FOR SHARE OF u,rp,t`, [user.tenantId,user.id,"employee:"+permission,worker,user.token_version]);
        Employee.require(rows.length, "Access denied", 403);
        return rows[0];
    }

    async list(a, f, c) {
        const { rows } = await c.query(`
            SELECT * FROM (
                SELECT e.*,d.name AS designation_name,
                    CASE WHEN d.id IS NULL THEN 'unresolved'
                         WHEN p.id IS NULL THEN 'missing_policy'
                         WHEN e.salary<p.min_salary THEN 'below_minimum'
                         WHEN e.salary>p.max_salary THEN 'above_maximum' END AS salary_violation
                FROM employees e LEFT JOIN employee_designations d ON d.tenant_id=e.tenant_id AND d.id=e.designation_id
                LEFT JOIN LATERAL (
                    SELECT * FROM salary_policies s WHERE s.tenant_id=e.tenant_id
                      AND (s.designation_id=d.id OR (NOT d.is_system AND s.designation_id IS NULL))
                      AND tstzrange(s.effective_from,s.effective_to,'[)') @> statement_timestamp()
                    ORDER BY s.designation_id NULLS LAST LIMIT 1
                ) p ON true
                WHERE e.tenant_id=$1 AND e.role<>'owner' AND ($2 OR (e.branch_id=$3 AND e.role<>'manager'))
                  AND ($4::uuid IS NULL OR e.branch_id=$4) AND ($5::uuid IS NULL OR e.designation_id=$5)
                  AND ($6::text IS NULL OR e.employment_status=$6)
                  AND ($7::boolean IS NULL OR (d.id IS NULL)=$7)
                  AND concat_ws(' ',e.name,e.phone,e.email,e.cnic) ILIKE '%' || $8 || '%'
            ) staff WHERE $9::boolean IS NULL OR (salary_violation IS NOT NULL)=$9
            ORDER BY name,id LIMIT $10 OFFSET $11`, [a.tenantId,a.owner,a.branchId,f.branchId,f.designationId,
                f.employmentStatus,f.unresolved,f.search ?? "",f.salaryViolation,f.limit,(f.page-1)*f.limit]);
        return { items: rows, page: f.page, limit: f.limit };
    }

    async create(a, data, c) {
        const { rows } = await c.query(`
            INSERT INTO employees(tenant_id,branch_id,designation_id,role,name,phone,cnic,email,joining_date,salary,bonus)
            SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11 WHERE $12 OR ($2::uuid=$13 AND $4::varchar<>'manager')
            RETURNING *`, [a.tenantId,data.branchId,data.designationId,data.role,data.name,data.phone,data.cnic,
                data.email,data.joiningDate,data.salary,data.bonus ?? 0,a.owner,a.branchId]);
        Employee.require(rows.length,"Access denied",403);
        return new Employee(rows[0]);
    }

    async update(a, row, changes, c) {
        const columns = ["name","phone","cnic","email","joining_date","employment_status","salary",
            "branch_id","designation_id","role","termination_reason","terminated_by"];
        const fields = columns.filter(k => Object.hasOwn(changes,k));
        const setters = fields.map((k,i) => k+"=$"+(i+5));
        if (fields.includes("employment_status")) setters.push(changes.employment_status === "terminated"
            ? "terminated_at=statement_timestamp()" : "terminated_at=NULL");
        Employee.require(setters.length && (a.owner || (!fields.includes("branch_id") && changes.role !== "manager")),
            "Invalid employee update",400);
        const { rows } = await c.query(`UPDATE employees SET ${setters.join(",")}
            WHERE tenant_id=$1 AND id=$2 AND role<>'owner' AND ($3 OR (branch_id=$4 AND role<>'manager'))
            RETURNING *`, [a.tenantId,row.id,a.owner,a.branchId,...fields.map(k=>changes[k])]);
        Employee.require(rows.length,"Employee unavailable",404);
        return new Employee(rows[0]);
    }

    async recordChanges(a, old, row, policy, reason, c, effectiveAt) {
        const values = [a.tenantId,row.id,row.branch_id,a.id,reason];
        if (old?.salary !== row.salary) await c.query(`INSERT INTO employee_salary_history
            (tenant_id,employee_id,branch_id,changed_by,reason,previous_salary,new_salary,salary_policy_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [...values,old?.salary,row.salary,policy.id]);
        if (old?.designation_id !== row.designation_id) await c.query(`INSERT INTO employee_designation_history
            (tenant_id,employee_id,branch_id,changed_by,reason,previous_designation_id,new_designation_id,effective_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8::timestamptz,statement_timestamp()))`,
            [...values,old?.designation_id,row.designation_id,effectiveAt]);
    }

    async history(a, row, kind, c) {
        const table = { history:"employment_history", "salary-history":"salary_history",
            "branch-history":"branch_history", "designation-history":"designation_history", transfers:"transfers" }[kind];
        const order = kind === "transfers" ? "requested_at" : kind === "branch-history" ? "effective_from" : "effective_at";
        const filter = kind === "history" ? `EXISTS (SELECT FROM employee_branch_history b
            WHERE b.tenant_id=h.tenant_id AND b.employee_id=h.employee_id AND b.branch_id=$4
              AND h.effective_at>=b.effective_from AND (b.effective_to IS NULL OR h.effective_at<b.effective_to))`
            : kind === "transfers" ? "false" : "h.branch_id=$4";
        const { rows } = await c.query(`SELECT h.* FROM employee_${table} h WHERE h.tenant_id=$1 AND h.employee_id=$2
            AND ($3 OR ${filter}) ORDER BY ${order} DESC`,
            [a.tenantId,row.id,a.owner,...(kind==="transfers"?[]:[a.branchId])]);
        return rows;
    }

    async recipients(tenant, branches, c) {
        const { rows } = await c.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
            LEFT JOIN employees e ON e.tenant_id=u.tenant_id AND e.id=u.employee_id
            WHERE u.tenant_id=$1 AND u.deleted_at IS NULL AND u.status='active'
              AND ((u.account_type='tenant_owner' AND r.name='OWNER') OR (u.account_type='tenant_manager'
                AND r.name='MANAGER' AND e.role='manager' AND e.employment_status='active'
                AND e.branch_id=ANY($2::uuid[]) AND EXISTS (SELECT FROM role_permissions rp
                    JOIN permissions p ON p.id=rp.permission_id WHERE rp.role_id=r.id AND p.code='employee:view')))`,
            [tenant,branches]);
        return rows.map(x=>x.id);
    }
}
