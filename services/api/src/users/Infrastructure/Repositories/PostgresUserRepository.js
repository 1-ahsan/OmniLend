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
            passwordHash: row.password_hash,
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
            RETURNING *;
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

        console.log("getRoleByName")
        console.log(result.rows[0])
        return result.rows[0];
    }
}