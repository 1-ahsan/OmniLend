import { check } from "../../domain/entities/Designation.js";

// A visible locked tuple with an in-progress writer belongs to this transaction.
// Released savepoints retain their own xmin. A newer committed writer is historical.
// age() gives the signed distance from our top-level xid, including across wraparound.
const fresh = column => `CASE WHEN ${column}=pg_current_xact_id()::xid THEN true
    WHEN age(${column})<0 THEN pg_xact_status((pg_current_xact_id()::text::bigint-age(${column}))::text::xid8)='in progress'
    ELSE false END`;

export default class PostgresCompensationRepository {
    async source({actor, client}, recovery, reverse, sourceId) {
        const { rows } = await client.query(recovery ? `
            SELECT p.sale_id,p.id AS payment_id,p.amount AS basis,p.status,
                CASE WHEN $4 THEN p.closed_at ELSE p.confirmed_at END AS instant,
                ${fresh("p.xmin")} AS fresh
            FROM payments p JOIN sales s ON s.tenant_id=p.tenant_id AND s.id=p.sale_id
            WHERE p.tenant_id=$1 AND s.branch_id=$2 AND p.id=$3 FOR UPDATE OF p` : `
            SELECT id AS sale_id,total_amount AS basis,status,
                CASE WHEN $4 THEN cancelled_at ELSE sale_date END AS instant,
                ${fresh("xmin")} AS fresh
            FROM sales WHERE tenant_id=$1 AND branch_id=$2 AND id=$3 FOR UPDATE`,
        [actor.tenantId,actor.branchId,sourceId,reverse]);
        check(rows.length,404,"Bonus source unavailable");
        return rows[0];
    }

    async eligible({actor,client}, employee, recovery) {
        const result = await client.query(`
            SELECT e.id FROM employees e
            WHERE e.tenant_id=$1 AND e.id=$2 AND e.employment_status='active'
                AND (NOT $3 OR (e.branch_id=$4 AND EXISTS (
                    SELECT FROM employee_designations d WHERE d.tenant_id=e.tenant_id AND d.id=e.designation_id
                        AND d.system_code='RECOVERY_AGENT' AND d.is_active FOR SHARE)))
            FOR SHARE OF e`,[actor.tenantId,employee,recovery,actor.branchId]);
        return result.rowCount === 1;
    }

    async automatic({actor,client}, type, day) {
        const {rows} = await client.query(`
            SELECT id,calculation_type,fixed_amount,percentage FROM bonus_policies
            WHERE tenant_id=$1 AND automatic AND bonus_type=$2
                AND daterange(effective_from,effective_to,'[)') @> $3::date FOR SHARE`,
        [actor.tenantId,type,day]);
        check(rows.length<=1,409,"Ambiguous automatic bonus");
        return rows[0];
    }

    async earn({actor,client}, source, employee, revision, type, policy, amount, day) {
        const {rows} = await client.query(`
            INSERT INTO bonus_entries(tenant_id,branch_id,employee_id,sale_id,payment_id,
                assignment_revision,bonus_type,policy_id,basis,amount,business_day,actor_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            ON CONFLICT (tenant_id,${source.payment_id ? "payment_id" : "sale_id"})
                WHERE payment_id IS ${source.payment_id ? "NOT" : ""} NULL AND reversal_of IS NULL
            DO NOTHING RETURNING *`,
        [actor.tenantId,actor.branchId,employee,source.sale_id,source.payment_id,revision,type,
            policy.id,source.basis,amount,day,actor.id]);
        return rows[0];
    }

    async reverse({actor,client}, source, day) {
        const {rows} = await client.query(`
            INSERT INTO bonus_entries(tenant_id,branch_id,employee_id,sale_id,payment_id,
                assignment_revision,bonus_type,policy_id,policy_snapshot,basis,amount,business_day,actor_id,reversal_of)
            SELECT tenant_id,branch_id,employee_id,sale_id,payment_id,assignment_revision,bonus_type,
                policy_id,policy_snapshot,basis,-amount,$5,$6,id
            FROM bonus_entries WHERE tenant_id=$1 AND branch_id=$2 AND sale_id=$3
                AND payment_id IS NOT DISTINCT FROM $4 AND reversal_of IS NULL
            ON CONFLICT (tenant_id,reversal_of) DO NOTHING RETURNING *`,
        [actor.tenantId,actor.branchId,source.sale_id,source.payment_id,day,actor.id]);
        return rows[0];
    }

    async salaryHistory({actor,client}, employee) {
        const {rows} = await client.query(`
            SELECT e.branch_id FROM employees e WHERE e.tenant_id=$1 AND e.id=$2`,
        [actor.tenantId,employee]);
        check(rows.length,404,"Employee unavailable");
        const branch = rows[0].branch_id;
        if (branch) {
            const result = await client.query(`SELECT id FROM branches WHERE tenant_id=$1 AND id=$2
                AND deleted_at IS NULL FOR SHARE`,[actor.tenantId,branch]);
            check(result.rowCount,409,"Employee branch unavailable");
        }
        const locked = await client.query(`SELECT id FROM employees WHERE tenant_id=$1 AND id=$2
            AND branch_id IS NOT DISTINCT FROM $3 FOR SHARE`,[actor.tenantId,employee,branch]);
        check(locked.rowCount,409,"Employee branch changed");
        actor.branchId = branch;
        return (await client.query(`
            SELECT id,new_salary,effective_at FROM employee_salary_history
            WHERE tenant_id=$1 AND employee_id=$2 ORDER BY effective_at DESC,created_at DESC,id`,
        [actor.tenantId,employee])).rows;
    }

    async preview({actor,client}, employee, month, history) {
        // Cancel an unpaid award in the same batch even if reversed after month end.
        const {rows} = await client.query(`
            WITH previous AS (
                SELECT month,closing_balance FROM monthly_salary_payments
                WHERE tenant_id=$1 AND employee_id=$2 ORDER BY month DESC LIMIT 1
            ), pending AS (
                SELECT b.id,b.amount FROM bonus_entries b
                LEFT JOIN bonus_entries original ON original.id=b.reversal_of
                WHERE b.tenant_id=$1 AND b.employee_id=$2
                    AND NOT EXISTS (SELECT FROM salary_bonus_entries WHERE entry_id=b.id)
                    AND (b.business_day<$3::date+interval '1 month' OR
                        (original.business_day<$3::date+interval '1 month' AND
                        NOT EXISTS (SELECT FROM salary_bonus_entries WHERE entry_id=original.id)))
            ), totals AS (
                SELECT COALESCE((SELECT closing_balance FROM previous),0.00) AS opening_balance,
                    COALESCE(sum(amount),0.00) AS net_bonus,
                    COALESCE(array_agg(id ORDER BY id),'{}') AS entries FROM pending
            )
            SELECT $2::uuid AS employee_id,$3::date::text AS month,$4::uuid AS salary_history_id,
                $5::numeric AS base_salary,t.*,
                greatest(0.00,opening_balance+net_bonus) AS bonus_paid,
                least(0.00,opening_balance+net_bonus) AS closing_balance,
                $5::numeric+greatest(0.00,opening_balance+net_bonus) AS total_paid
            FROM totals t WHERE NOT EXISTS (SELECT FROM previous WHERE month+interval '1 month'<>$3::date)`,
        [actor.tenantId,employee,month,history.id,history.new_salary]);
        check(rows.length,409,"Expected next unsettled month");
        return rows[0];
    }

    async settle({actor,client}, quote) {
        const {rows} = await client.query(`
            INSERT INTO monthly_salary_payments(tenant_id,employee_id,actor_id,month,salary_history_id,
                base_salary,opening_balance,net_bonus) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            RETURNING *,month::text AS month`,[actor.tenantId,quote.employee_id,actor.id,quote.month,
            quote.salary_history_id,quote.base_salary,quote.opening_balance,quote.net_bonus]);
        await client.query(`INSERT INTO salary_bonus_entries(tenant_id,employee_id,payment_id,entry_id)
            SELECT $1,$2,$3,unnest($4::uuid[])`,[actor.tenantId,quote.employee_id,rows[0].id,quote.entries]);
        return {...rows[0],entries:quote.entries};
    }
}
