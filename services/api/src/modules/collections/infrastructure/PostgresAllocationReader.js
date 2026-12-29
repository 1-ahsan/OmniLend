import { requirePayment } from "../domain/payment.js";

export class PostgresAllocationReader {
    async read(actor,sale,client) {
        return (await this.readMany(actor,[sale],client)).get(sale.id);
    }

    async readMany(actor,sales,client) {
        requirePayment(client?.getTransactionStatus?.()==="T",400,"Active transaction required");
        const {rows}=await client.query(`
            SELECT s.id, bool_or(p.status='recorded') IS TRUE AS "hasPendingReceipts",
                bool_or(p.status='legacy') IS TRUE AS legacy,
                coalesce(sum(p.amount) FILTER (WHERE p.status='confirmed'),0.00)::text AS "effectiveTotal",
                coalesce(a.down,0.00)::text AS "effectiveDownPayment", coalesce(a.lines,'[]') AS allocations
            FROM sales s LEFT JOIN payments p ON (p.tenant_id,p.sale_id)=(s.tenant_id,s.id)
            LEFT JOIN LATERAL (
                SELECT sum(x.amount) FILTER (WHERE x.kind='down_payment') AS down,
                    jsonb_agg(jsonb_build_object('installmentId',x.installment_id,'amount',x.amount::text,
                        'confirmedAt',r.confirmed_at) ORDER BY r.confirmed_at,r.id,x.installment_id)
                        FILTER (WHERE x.kind='installment') AS lines
                FROM payment_allocations x JOIN payments r
                    ON (r.tenant_id,r.sale_id,r.id)=(x.tenant_id,x.sale_id,x.payment_id)
                WHERE x.tenant_id=s.tenant_id AND x.sale_id=s.id AND r.status='confirmed'
            ) a ON true
            WHERE s.tenant_id=$1 AND ($2::uuid IS NULL OR s.branch_id=$2) AND s.id=ANY($3::uuid[])
            GROUP BY s.id,a.down,a.lines`,[actor.tenantId,actor.branchId,sales.map(s=>s.id)]);
        requirePayment(rows.length===sales.length,404,"Sale unavailable");
        const states=new Map();
        for (const {id,legacy,...state} of rows) {
            requirePayment(!legacy,409,"Sale requires legacy reconciliation");
            states.set(id,state);
        }
        for (const sale of sales) {
            const state=states.get(sale.id);
            requirePayment(!(sale.deliveredAt && sale.downPaymentDue!==state.effectiveDownPayment),
                503,"Missing delivery allocations");
        }
        return states;
    }
}
