
import IBranchRepository from "../../domain/repositories/IBranchRepository.js";

export default class PostgresBranchRepository extends IBranchRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async create(branch, client = this.pool) {
        console.log("branch")
        console.log(branch)
        const query = `
            INSERT INTO branches (
                tenant_id,
                branch_name,
                code,
                branch_phone,
                branch_address,
                region,
                opening_date
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *;
        `;

        const values = [
            branch.tenantId,
            branch.branchName,
            branch.code,
            branch.branchPhone,
            branch.branchAddress,
            branch.region,
            branch.openingDate
        ];

        const result = await client.query(query, values);

        return result.rows[0];
    }

    async findByIdForUpdate(tenantId,client= this.pool) {
        const query = `
            SELECT *
            FROM branches
            WHERE tenant_id = $1
            ORDER BY created_at DESC
        `;

        const result = await client.query(query, [tenantId]);

        return result.rows;
    }

    // async countByTenantId(tenantId, client = this.pool) {
    //     const query = `
    //         SELECT COUNT(*) AS total
    //         FROM branches
    //         WHERE tenant_id = $1
    //     `;

    //     const result = await client.query(query, [tenantId]);

    //     return Number(result.rows[0].total);
    // }

    async countByTenantId(tenantId, client = this.pool) {
        const query = `
            SELECT COUNT(*) AS total
            FROM branches
            WHERE tenant_id = $1
            AND deleted_at IS NULL
        `;

        const result = await client.query(query, [tenantId]);

        return Number(result.rows[0].total);
    }

    async getAll(tenantId, client = this.pool) {
        const query = `
            SELECT *
            FROM branches
            WHERE tenant_id = $1
            ORDER BY created_at DESC
        `;

        const result = await client.query(query, [tenantId]);

        return result.rows;
    }

    async findById(branchId, tenantId, client = this.pool) {
        const query = `
            SELECT *
            FROM branches
            WHERE id = $1
            AND tenant_id = $2
            LIMIT 1
        `;

        const result = await client.query(query, [
            branchId,
            tenantId
        ]);

        return result.rows[0] || null;
    }

    async update(branchId, tenantId, branch, client = this.pool) {

        const query = `
            UPDATE branches
            SET
                branch_name = $1,
                branch_phone = $2,
                branch_address = $3,
                region = $4,
                opening_date = $5,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $6
            AND tenant_id = $7
            RETURNING *;
        `;
        console.log(branch)

        const values = [
            branch.branchName,
            branch.branchPhone,
            branch.branchAddress,
            branch.region,
            branch.openingDate,
            branchId,
            tenantId
        ];

        const result = await client.query(query, values);

        return result.rows[0] || null;
    }


    async updateStatus(branchId, tenantId, status, client = this.pool) {

        const query = `
            UPDATE branches
            SET
                status = $1,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $2
            AND tenant_id = $3
            RETURNING *;
        `;

        const values = [
            status,
            branchId,
            tenantId
        ];

        const result = await client.query(query, values);

        return result.rows[0] || null;
    }


    async softDelete(branchId, tenantId, client = this.pool) {

        const query = `
            UPDATE branches
            SET
                deleted_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $1
            AND tenant_id = $2
            AND deleted_at IS NULL
            RETURNING *;
        `;

        const result = await client.query(query, [
            branchId,
            tenantId
        ]);

        console.log("Soft delete result:", result.rows);

        return result.rows[0] || null;
    }

    
    async getOverview(tenantId, client = this.pool) {

        const query = `
            SELECT
                COUNT(b.id) AS total_branches,

                COUNT(b.id) FILTER (
                    WHERE b.status = 'active'
                ) AS active_branches,

                COUNT(b.id) FILTER (
                    WHERE b.status = 'inactive'
                ) AS inactive_branches,

                COUNT(b.id) FILTER (
                    WHERE NOT EXISTS (
                        SELECT 1
                        FROM employees e
                        WHERE e.tenant_id = b.tenant_id
                        AND e.branch_id = b.id
                        AND e.role = 'manager'
                    )
                ) AS unassigned_branches,

                (
                    SELECT COUNT(*)
                    FROM employees e
                    INNER JOIN branches assigned_branch
                        ON assigned_branch.id = e.branch_id
                        AND assigned_branch.tenant_id = e.tenant_id
                    WHERE e.tenant_id = $1
                    AND e.role = 'manager'
                    AND assigned_branch.deleted_at IS NULL
                ) AS assigned_managers

            FROM branches b
            WHERE b.tenant_id = $1
            AND b.deleted_at IS NULL;
        `;

        const result = await client.query(query, [tenantId]);

        const row = result.rows[0];

        return {
            totalBranches: Number(row.total_branches),
            activeBranches: Number(row.active_branches),
            inactiveBranches: Number(row.inactive_branches),
            assignedManagers: Number(row.assigned_managers),
            unassignedBranches: Number(row.unassigned_branches)
        };
    }




}
