
import { Manager } from "../../domain/entities/Manager.js";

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
                joining_date
            )
            VALUES (
                $1, $2, $3, $4, $5, $6,
                'manager', $7, $8, $9, $10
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
            manager.joiningDate
        ];

        const result = await client.query(query, values);

        return result.rows[0];
    }


    async findById(managerId, tenantId, client = this.pool) {

        const query = `
            SELECT *
            FROM employees
            WHERE id = $1
            AND tenant_id = $2
            AND role = 'manager'
            LIMIT 1;
        `;

        const values = [managerId, tenantId];

        const result = await client.query(query, values);

        return result.rows[0] || null;
    }


    async findAllByTenantId(tenantId, client = this.pool) {

        const query = `
            SELECT *
            FROM employees
            WHERE tenant_id = $1
            AND role = 'manager'
            ORDER BY created_at DESC;
        `;

        const values = [tenantId];

        const result = await client.query(query, values);

        return result.rows;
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
                employment_status = $7,
                joining_date = $8
            WHERE id = $9
            AND tenant_id = $10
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
            manager.employmentStatus,
            manager.joiningDate,
            managerId,
            tenantId
        ];

        const result = await client.query(query, values);

        return result.rows[0] || null;
    }

    async delete(managerId, tenantId, client = this.pool) {

        const query = `
            DELETE FROM employees
            WHERE id = $1
            AND tenant_id = $2
            AND role = 'manager'
            RETURNING *;
        `;

        const result = await client.query(query, [
            managerId,
            tenantId
        ]);

        return result.rows[0] || null;
    }



}
