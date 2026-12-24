
import IBranchRepository from "../../domain/repositories/IBranchRepository.js";

export default class PostgresBranchRepository extends IBranchRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async write(client, query, values) {
        try {
            return await client.query(query, values);
        } catch (error) {
            if (["22001", "22007", "22008", "22021", "22P02"].includes(error.code)) {
                throw Object.assign(new Error("Invalid branch details"), { statusCode: 400 });
            }
            throw error;
        }
    }

    async lockBranch(branchId, tenantId, client) {
        const { rows } = await client.query(`
            SELECT * FROM branches WHERE id=$1 AND tenant_id=$2
            AND deleted_at IS NULL FOR UPDATE`, [branchId, tenantId]);
        return rows[0];
    }

    async hasPendingPayments(branchId, tenantId, client) {
        const result = await client.query(
            "SELECT 1 FROM vendor_payments WHERE tenant_id=$1 AND branch_id=$2 AND status='pending_approval' LIMIT 1",
            [tenantId,branchId]);
        return result.rowCount > 0;
    }

    async hasPendingPurchases(branchId, tenantId, client) {
        const result = await client.query(
            "SELECT 1 FROM purchases WHERE tenant_id=$1 AND branch_id=$2 AND status='pending_approval' LIMIT 1",
            [tenantId,branchId]);
        return result.rowCount > 0;
    }

    // Financial writers must lock tenant first, then this branch FOR SHARE.
    // Require active for new business. Allow settlement on inactive, never deleted.
    async hasOpenStockTransfers(branchId,tenantId,client) {
        const result=await client.query(`SELECT 1 FROM stock_transfers WHERE tenant_id=$1
            AND $2 IN (source_branch_id,destination_branch_id)
            AND status IN ('pending_approval','approved','in_transit','discrepancy') LIMIT 1`,[tenantId,branchId]);
        return result.rowCount>0;
    }

    async hasPhysicalStock(branchId,tenantId,client) {
        const result=await client.query(`SELECT 1 FROM inventory_units WHERE tenant_id=$1 AND branch_id=$2
            AND status IN ('AVAILABLE','RESERVED','DAMAGED','IN_TRANSIT') LIMIT 1`,[tenantId,branchId]);
        return result.rowCount>0;
    }

    async hasObligations(branchId, tenantId, client) {
        const { rows } = await client.query(`
            SELECT EXISTS (
                SELECT FROM purchase_returns WHERE branch_id=$1 AND tenant_id=$2 AND status='pending_approval'
            ) OR EXISTS (
                SELECT FROM sales s
                WHERE s.branch_id=$1 AND s.tenant_id=$2 AND (
                    EXISTS (SELECT FROM sale_installments i
                        WHERE i.tenant_id=s.tenant_id AND i.sale_id=s.id
                        AND i.status IN ('pending','partial','overdue'))
                    OR (s.status IN ('approved','completed') AND s.total_amount >
                        (SELECT COALESCE(SUM(p.amount),0) FROM payments p
                         WHERE p.tenant_id=s.tenant_id AND p.sale_id=s.id))
                )
            ) OR EXISTS (
                SELECT FROM purchases p LEFT JOIN vendor_purchase_balances b USING(tenant_id,id)
                WHERE p.branch_id=$1 AND p.tenant_id=$2 AND (p.status IN ('draft','approved','pending_approval')
                  OR (p.status='received' AND (b.obligation IS DISTINCT FROM p.total_amount-approved_return_value(p.tenant_id,p.id) OR b.outstanding<>0)))
            ) OR EXISTS (
                SELECT FROM vendor_payments p LEFT JOIN vendor_payment_balances b USING(tenant_id,id)
                WHERE p.branch_id=$1 AND p.tenant_id=$2 AND (p.status IN ('pending_approval','legacy')
                  OR (p.status='approved' AND (b.paid IS DISTINCT FROM p.amount OR b.available<>0)))
            ) AS unresolved`, [branchId, tenantId]);
        return rows[0].unresolved;
    }

    async codeExists(tenantId, code, client) {
        const result = await client.query("SELECT 1 FROM branches WHERE tenant_id=$1 AND code=$2",
            [tenantId, code]);
        return result.rowCount > 0;
    }

    async create(branch, client = this.pool) {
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
            ON CONFLICT (tenant_id, code) DO NOTHING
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

        const result = await this.write(client, query, values);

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
            WHERE tenant_id = $1 AND deleted_at IS NULL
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
            AND tenant_id = $2 AND deleted_at IS NULL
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
            AND tenant_id = $7 AND deleted_at IS NULL
            RETURNING *;
        `;

        const values = [
            branch.branchName,
            branch.branchPhone,
            branch.branchAddress,
            branch.region,
            branch.openingDate,
            branchId,
            tenantId
        ];

        const result = await this.write(client, query, values);

        return result.rows[0] || null;
    }


    async updateStatus(branchId, tenantId, status, client = this.pool) {

        const query = `
            UPDATE branches
            SET
                status = $1,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $2
            AND tenant_id = $3 AND deleted_at IS NULL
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


    async discardBranchDrafts(branchId, tenantId, client) {
        const result = await client.query("DELETE FROM sale_drafts WHERE tenant_id=$1 AND branch_id=$2",
            [tenantId, branchId]);
        return result.rowCount;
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
                        AND e.role = 'manager' AND e.employment_status = 'active'
                    )
                ) AS unassigned_branches,

                (
                    SELECT COUNT(*)
                    FROM employees e
                    INNER JOIN branches assigned_branch
                        ON assigned_branch.id = e.branch_id
                        AND assigned_branch.tenant_id = e.tenant_id
                    WHERE e.tenant_id = $1
                    AND e.role = 'manager' AND e.employment_status = 'active'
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
