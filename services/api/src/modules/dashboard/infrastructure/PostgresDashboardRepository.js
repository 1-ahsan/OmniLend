export class PostgresDashboardRepository {
    async snapshot(client) {
        await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
        const { rows } = await client.query(`
            WITH snapshot AS (SELECT statement_timestamp() AS instant),
            local_day AS (SELECT instant, (instant AT TIME ZONE 'Asia/Karachi')::date AS day FROM snapshot)
            SELECT instant AS "asOf", to_char(day,'YYYY-MM-DD') AS "businessDate",
                day::timestamp AT TIME ZONE 'Asia/Karachi' AS "dayStart",
                (day+1)::timestamp AT TIME ZONE 'Asia/Karachi' AS "dayEnd"
            FROM local_day`);
        return rows[0];
    }

    async inventory({ client, tenantId, branchId }) {
        const { rows } = await client.query(`
            SELECT coalesce(sum(s.quantity),0)::int AS "availableQuantity",
                count(DISTINCT s.product_id) FILTER (WHERE s.quantity > 0)::int AS "inStockProductCount"
            FROM branch_inventory s
            JOIN products p ON (p.tenant_id,p.id)=(s.tenant_id,s.product_id)
            JOIN branches b ON (b.tenant_id,b.id)=(s.tenant_id,s.branch_id)
            WHERE s.tenant_id=$1 AND ($2::uuid IS NULL OR s.branch_id=$2)`, [tenantId, branchId]);
        return rows[0];
    }

    async drafts({ client, tenantId, branchId }) {
        // Approval and discard remove the draft. Visibility spans all branch creators.
        const { rows } = await client.query(`
            SELECT count(*)::int AS "openCount" FROM sale_drafts
            WHERE tenant_id=$1 AND branch_id=$2`, [tenantId, branchId]);
        return rows[0];
    }
}
