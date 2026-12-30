export class PostgresDashboardFinancials {
    constructor(client) { this.client = client; }

    async aggregate({tenantId,branchId,businessDate,dayStart,dayEnd,asOf},
        {operatorId,agentId,schedules,recovery,compare}) {
        // Reduce each one-to-many relationship before joining monetary totals.
        const {rows} = await this.client.query(`
            WITH scope AS (
                SELECT id,branch_name FROM branches WHERE deleted_at IS NULL AND tenant_id=$1 AND ($2::uuid IS NULL OR id=$2)
            ), approved AS (
                SELECT s.id,s.branch_id,s.total_amount,s.sale_date,s.status,s.sale_mode,s.delivered_at
                FROM sales s JOIN scope b ON b.id=s.branch_id
                WHERE s.tenant_id=$1 AND s.source_draft_id IS NOT NULL
                  AND s.status IN ('approved','completed') AND s.sale_date<=$6
            ), receipts AS (
                SELECT p.id,p.sale_id,p.amount,p.confirmed_at FROM payments p
                JOIN approved s ON s.id=p.sale_id
                WHERE p.tenant_id=$1 AND p.status='confirmed' AND p.confirmed_at<=$6
                  AND ($7::uuid IS NULL OR p.received_by=$7)
            ), paid AS (
                SELECT sale_id,sum(amount) received,
                    sum(amount) FILTER (WHERE confirmed_at >= $4 AND confirmed_at < $5) collected
                FROM receipts GROUP BY sale_id
            ), credits AS (
                SELECT a.sale_id,a.installment_id,sum(a.amount) amount
                FROM payment_allocations a JOIN receipts p ON p.id=a.payment_id AND p.sale_id=a.sale_id
                WHERE $9::boolean AND a.tenant_id=$1 AND a.kind='installment'
                GROUP BY a.sale_id,a.installment_id
            ), arrears AS (
                SELECT i.sale_id,count(*) FILTER (WHERE i.due_date<$3::date) n,
                    sum(i.amount-coalesce(c.amount,0)) FILTER (WHERE i.due_date<$3::date) amount,
                    sum(i.amount-coalesce(c.amount,0)) outstanding
                FROM sale_installments i JOIN approved s ON s.id=i.sale_id
                LEFT JOIN credits c ON c.sale_id=i.sale_id AND c.installment_id=i.id
                WHERE $9 AND i.tenant_id=$1 AND i.status<>'cancelled' AND s.delivered_at<=$6 AND s.sale_mode='installment' AND s.status='approved'
                  AND i.amount>coalesce(c.amount,0)
                GROUP BY i.sale_id
            ), workloads AS (
                SELECT latest.recovery_agent_id AS "employeeId",count(*) AS "activeSalesCount",
                    coalesce(sum(a.n),0) AS "overdueCount",coalesce(sum(a.amount),0.00)::text AS "overdueAmount"
                FROM approved s LEFT JOIN arrears a ON a.sale_id=s.id
                JOIN LATERAL (
                    SELECT recovery_agent_id FROM sale_recovery_assignments
                    WHERE tenant_id=$1 AND sale_id=s.id AND assigned_at<=$6
                    ORDER BY revision DESC LIMIT 1
                ) latest ON latest.recovery_agent_id IS NOT NULL
                WHERE $10::boolean AND s.status='approved' AND s.sale_mode='installment'
                  AND ($8::uuid IS NULL OR latest.recovery_agent_id=$8)
                GROUP BY latest.recovery_agent_id
            ), figures AS (
                SELECT s.branch_id,count(*) FILTER (WHERE sale_date >= $4 AND sale_date < $5) n,
                    sum(total_amount) FILTER (WHERE sale_date >= $4 AND sale_date < $5) gross,
                    sum(p.collected) collected,sum(p.received) received,
                    sum(a.outstanding) outstanding,
                    sum(a.n) overdue_count,sum(a.amount) overdue
                FROM approved s LEFT JOIN paid p ON p.sale_id=s.id LEFT JOIN arrears a ON a.sale_id=s.id
                WHERE $8 IS NULL GROUP BY s.branch_id
            ), transfers AS (
                SELECT branch_id,sum(amount) FILTER (WHERE status='confirmed' AND decided_at<=$6) sent,
                    count(*) FILTER (WHERE status='pending') pending_count,
                    sum(amount) FILTER (WHERE status='pending') pending
                FROM cash_handovers WHERE $8 IS NULL AND tenant_id=$1 AND ($2 IS NULL OR branch_id=$2)
                  AND ($7 IS NULL OR operator_id=$7) AND initiated_at<=$6 GROUP BY branch_id
            )
            SELECT b.id,b.branch_name,coalesce(sum(f.n),0)::int sales_count,
                CASE WHEN $7 IS NULL THEN coalesce(sum(gross),0.00)::text END sales_amount,coalesce(sum(collected),0.00)::text collected,
                CASE WHEN $7 IS NULL THEN coalesce(sum(outstanding),0.00)::text END outstanding,
                coalesce(sum(overdue),0.00)::text overdue,
                coalesce(sum(overdue_count),0)::int overdue_count,
                coalesce(sum(pending_count),0)::int pending_count,coalesce(sum(pending),0.00)::text pending,
                coalesce(sum(sent),0.00)::text sent,
                (coalesce(sum(received),0.00)-coalesce(sum(sent),0.00))::text held,
                (coalesce(sum(received),0.00)-coalesce(sum(sent),0.00)-coalesce(sum(pending),0.00))::text available,
                CASE WHEN grouping(b.id)=1 THEN
                    (SELECT coalesce(json_agg(w ORDER BY "employeeId"),'[]') FROM workloads w) END workload
            FROM scope b LEFT JOIN figures f ON f.branch_id=b.id LEFT JOIN transfers t ON t.branch_id=b.id
            GROUP BY GROUPING SETS ((),(b.id,b.branch_name))
            HAVING grouping(b.id)=1 OR $11::boolean
            ORDER BY grouping(b.id) DESC,b.branch_name,b.id`,
        [tenantId,branchId,businessDate,dayStart,dayEnd,asOf,operatorId,agentId,schedules,recovery,compare]);
        return rows;
    }
}
