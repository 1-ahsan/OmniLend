import IUserRepository from "../../Domain/Repositries/IUserRepository.js";
import User from "../../Domain/Entities/User.js";

export default class PostgresUserRepository extends IUserRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    mapToEntity(row) {
        if (!row) return null;

        return new User({
            id: row.id,
            tenantId: row.tenant_id,
            employeeId: row.employee_id,
            email: row.email,
            accountType: row.account_type,
            roleId: row.role_id,
            status: row.status,
            deletedAt: row.deleted_at,
            createdAt: row.created_at,
            updatedAt: row.updated_at
        });
    }

    async create(user,client=this.pool) {
        const query = `
            INSERT INTO users (
                tenant_id,
                employee_id,
                email,
                password_hash,
                account_type,
                role_id
            )
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *;
        `;

        const values = [
            user.tenantId,
            user.employeeId,
            user.email,
            user.passwordHash,
            user.accountType,
            user.roleId
        ];

        const result = await client.query(query, values);

        return this.mapToEntity(result.rows[0]);
    }

    async findById(userId, tenantId) {
        const query = `
            SELECT *
            FROM users
            WHERE id = $1
              AND tenant_id = $2
              AND deleted_at IS NULL;
        `;

        const result = await this.pool.query(query, [
            userId,
            tenantId
        ]);

        return this.mapToEntity(result.rows[0]);
    }

    async search(filters) {
        const {
            tenantId,
            roleId,
            status,
            search,
            limit = 20,
            offset = 0
        } = filters;

        const conditions = [
            "tenant_id = $1",
            "deleted_at IS NULL"
        ];

        const values = [tenantId];

        if (roleId) {
            values.push(roleId);
            conditions.push(`role_id = $${values.length}`);
        }

        if (status) {
            values.push(status);
            conditions.push(`status = $${values.length}`);
        }

        if (search) {
            values.push(`%${search}%`);
            conditions.push(`email ILIKE $${values.length}`);
        }

        values.push(limit);
        const limitPosition = values.length;

        values.push(offset);
        const offsetPosition = values.length;

        const query = `
            SELECT *
            FROM users
            WHERE ${conditions.join(" AND ")}
            ORDER BY created_at DESC
            LIMIT $${limitPosition}
            OFFSET $${offsetPosition};
        `;

        const result = await this.pool.query(query, values);

        return result.rows.map(row => this.mapToEntity(row));
    }

    async softDelete(userId, tenantId,client=this.pool) {
        const query = `
            UPDATE users
            SET
                deleted_at = NOW(),
                updated_at = NOW()
            WHERE id = $1
              AND tenant_id = $2
              AND deleted_at IS NULL
            RETURNING *;
        `;

        const result = await client.query(query, [
            userId,
            tenantId
        ]);

        return this.mapToEntity(result.rows[0]);
    }

    async permanentlyDeleteByEmployeeId(employeeId, tenantId, client = this.pool) {

        const query = `
            DELETE FROM users
            WHERE employee_id = $1
            AND tenant_id = $2
            AND account_type <> 'tenant_manager'
            RETURNING id;
        `;

        const result = await client.query(query, [
            employeeId,
            tenantId
        ]);

        return result.rows[0] || null;
    }

    async getRoleByName(roleName,client= this.pool){
        const query=`
            SELECT
                * from roles r  
                where r.name = $1
        `;

        const result = await client.query(query,[roleName.toUpperCase()])


        return result.rows[0];
    }

    async authorizedEmployee(actor, employeeId, action, client) {
        const { rows } = await client.query(`
            SELECT e.id,e.tenant_id,e.salary,e.role,e.employment_status,e.branch_id
            FROM employees e JOIN users u ON u.tenant_id=e.tenant_id
            JOIN employee_designations d ON d.id=e.designation_id AND d.tenant_id=e.tenant_id
            JOIN roles r ON r.id=u.role_id
            JOIN role_permissions rp ON rp.role_id=r.id JOIN permissions p ON p.id=rp.permission_id
            JOIN tenants t ON t.id=e.tenant_id
            WHERE e.id=$1 AND e.tenant_id=$2 AND u.id=$3 AND u.token_version=$4
              AND u.status='active' AND u.deleted_at IS NULL AND NOT u.must_change_password
              AND t.status IN ('active','trial') AND t.deleted_at IS NULL
              AND d.is_active AND d.is_system AND d.is_login_eligible
              AND ((e.role='manager' AND d.system_code='BRANCH_MANAGER')
                OR (e.role='operator' AND d.system_code='DATA_OPERATOR'))
              AND p.code=e.role || ':' || $5
              AND ((r.name='OWNER' AND u.account_type='tenant_owner') OR
                  (e.role='operator' AND r.name='MANAGER' AND u.account_type='tenant_manager'
                   AND EXISTS (SELECT 1 FROM employees m JOIN branches b ON b.id=m.branch_id AND b.tenant_id=m.tenant_id
                       WHERE m.tenant_id=e.tenant_id AND m.id=u.employee_id AND m.role='manager'
                         AND m.branch_id=e.branch_id AND m.employment_status='active'
                         AND NOT EXISTS (SELECT FROM employee_transfers x WHERE x.tenant_id=m.tenant_id
                            AND x.employee_id=m.id AND x.status='pending' AND x.effective_at<=clock_timestamp())
                         AND b.status='active' AND b.deleted_at IS NULL FOR SHARE OF m,b)))
            FOR UPDATE OF e FOR SHARE OF u,rp`, [employeeId, actor.tenantId, actor.id, actor.token_version, action]);
        return rows[0];
    }

    async accountForEmployee(tenant, employee, client) {
        const { rows } = await client.query(`SELECT id,status,deleted_at,email,account_type FROM users
            WHERE tenant_id=$1 AND employee_id=$2 FOR UPDATE`, [tenant,employee]);
        return rows[0];
    }

    async changeLoginRole(tenant, employee, role, email, client) {
        const { rows } = await client.query(`UPDATE users SET
            role_id=(SELECT id FROM roles WHERE name=$3),
            account_type=CASE WHEN $3='MANAGER' THEN 'tenant_manager' ELSE 'tenant_user' END,
            status=CASE WHEN status='locked' THEN status WHEN $3 IS NULL THEN 'inactive' ELSE 'active' END,
            email=COALESCE($4,email),updated_at=clock_timestamp()
            WHERE tenant_id=$1 AND employee_id=$2 AND deleted_at IS NULL RETURNING id,role_id,status`,
            [tenant,employee,role,email]);
        return rows[0];
    }

    async linkedAccount(employee, client) {
        const { rows } = await client.query(`
            SELECT u.id,u.status FROM users u JOIN roles r ON r.id=u.role_id
            WHERE u.tenant_id=$1 AND u.employee_id=$2 AND u.deleted_at IS NULL
              AND (($3='manager' AND u.account_type='tenant_manager' AND r.name='MANAGER')
                OR ($3='operator' AND u.account_type='tenant_user' AND r.name='DATA_OPERATOR'))
            FOR UPDATE OF u`, [employee.tenant_id, employee.id, employee.role]);
        return rows[0];
    }

    async setTemporary(tenantId, userId, hash, hours, client) {
        const { rows } = await client.query(`
            UPDATE users SET password_hash=COALESCE($3,password_hash),must_change_password=true,
                temporary_password_expires_at=clock_timestamp()+$4::integer*interval '1 hour',
                updated_at=clock_timestamp()
            WHERE tenant_id=$1 AND id=$2 AND status='active' AND deleted_at IS NULL
            RETURNING temporary_password_expires_at`, [tenantId,userId,hash,hours]);
        return rows[0]?.temporary_password_expires_at;
    }

    async setStatus(tenantId, userId, status, client) {
        const result = await client.query(`
            UPDATE users SET status=$3,updated_at=clock_timestamp()
            WHERE tenant_id=$1 AND id=$2 AND deleted_at IS NULL AND status<>'locked'`, [tenantId,userId,status]);
        return result.rowCount;
    }

    async invalidateTenantSessions(tenantId, client) {
        const result = await client.query(`
            UPDATE users SET token_version = token_version + 1, updated_at = clock_timestamp()
            WHERE tenant_id = $1
        `, [tenantId]);
        return result.rowCount;
    }

    async invalidateSessions(tenantId, employeeId, client) {
        await client.query(`
            UPDATE users SET token_version=token_version+1,updated_at=clock_timestamp()
            WHERE tenant_id=$1 AND employee_id=$2`, [tenantId,employeeId]);
    }

    async ownerIds(tenantId, client) {
        const { rows } = await client.query(`
            SELECT u.id FROM users u JOIN roles r ON u.role_id=r.id
            WHERE u.tenant_id=$1 AND u.account_type='tenant_owner' AND r.name='OWNER'
            AND u.status='active' AND u.deleted_at IS NULL ORDER BY u.id FOR SHARE OF u`, [tenantId]);
        return rows.map(row => row.id);
    }
}
