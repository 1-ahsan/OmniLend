
import { authenticationContext } from "../../../../../system-foundations/authentication/infrastructure/authenticationContext.js";

const profile = `m.id, m.tenant_id, m.branch_id, m.designation_id, m.role, m.name,
    m.phone, m.email, m.joining_date, m.employment_status, m.created_at, m.updated_at,
    account.status AS account_status, account.must_change_password,
    EXISTS (SELECT 1 ${authenticationContext}
        AND u.id=account.id AND u.tenant_id=m.tenant_id AND u.employee_id=m.id) AS login_eligible`;

const managers = `FROM employees m
    LEFT JOIN users account ON account.tenant_id=m.tenant_id AND account.employee_id=m.id
        AND account.account_type='tenant_manager' AND account.deleted_at IS NULL
    WHERE m.tenant_id=$1 AND m.role='manager'`;

export class PostgresManagerRepository {

    constructor(pool) {
        this.pool = pool;
    }


    async create(manager, client = this.pool) {
        const query = `
            INSERT INTO employees (
                tenant_id,
                branch_id,
                name,
                phone,
                cnic,
                email,
                role,
                salary,
                bonus,
                employment_status,
                joining_date,
                designation_id
            )
            VALUES (
                $1, $2, $3, $4, $5, $6,
                'manager', $7, $8, $9, $10, $11
            )
            RETURNING *;
        `;

        const values = [
            manager.tenantId,
            manager.branchId,
            manager.name,
            manager.phone,
            manager.cnic,
            manager.email,
            manager.salary,
            manager.bonus,
            manager.employmentStatus,
            manager.joiningDate,
            manager.designationId
        ];

        const result = await client.query(query, values);

        return result.rows[0];
    }


    async findById(managerId, tenantId, client = this.pool, lock = false, detail = true) {
        const { rows } = await client.query(`
            SELECT ${profile} ${detail ? ", m.salary, m.bonus, m.cnic" : ""}
            ${managers} AND m.id=$2 ${lock ? "FOR UPDATE OF m" : ""}`,
            [tenantId, managerId]);
        return rows[0] ?? null;
    }

    async findAllByTenantId(tenantId, client = this.pool) {
        const { rows } = await client.query(`
            SELECT ${profile} ${managers} ORDER BY m.created_at DESC`, [tenantId]);
        return rows;
    }

    async update(managerId, tenantId, manager, client = this.pool) {

        const query = `
            UPDATE employees
            SET
                branch_id = $1,
                name = $2,
                phone = $3,
                cnic = $4,
                salary = $5,
                bonus = $6,
                joining_date = $7
            WHERE id = $8
            AND tenant_id = $9
            AND role = 'manager'
            RETURNING *;
        `;

        const values = [
            manager.branchId,
            manager.name,
            manager.phone,
            manager.cnic,
            manager.salary,
            manager.bonus,
            manager.joiningDate,
            managerId,
            tenantId
        ];

        const result = await client.query(query, values);

        return result.rows[0] || null;
    }

    async changeStatus(managerId, tenantId, status, client) {
        const { rows } = await client.query(`
            UPDATE employees SET employment_status=$3
            WHERE id=$1 AND tenant_id=$2 AND role='manager'
            AND employment_status <> 'terminated' RETURNING *`, [managerId, tenantId, status]);
        return rows[0];
    }
}
