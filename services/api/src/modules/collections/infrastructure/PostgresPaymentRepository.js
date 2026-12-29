export class PostgresPaymentRepository {
    constructor(actor, client) {
        this.client = client;
        this.scope = [actor.tenantId, actor.branchId, actor.employeeId];
    }

    async one(sql, params) {
        return (await this.client.query(sql, params)).rows[0];
    }

    branch() {
        return this.one("SELECT status,deleted_at FROM branches WHERE tenant_id=$1 AND id=$2 FOR SHARE",
            this.scope.slice(0,2));
    }

    own({ id=null, key=null }, lock=true) {
        return this.one(`SELECT p.* FROM payments p JOIN sales s ON s.tenant_id=p.tenant_id AND s.id=p.sale_id
            WHERE p.tenant_id=$1 AND s.branch_id=$2 AND p.received_by=$3 AND p.status<>'legacy'
            AND (p.id=$4 OR p.request_key=$5) ${lock ? "FOR UPDATE OF p" : ""}`, [...this.scope,id,key]);
    }

    async balances(sale) {
        const params = [...this.scope.slice(0,2),sale.saleId];
        const row = await this.one(`SELECT s.customer_id,s.total_amount,
            EXISTS(SELECT FROM payments p WHERE p.tenant_id=s.tenant_id AND p.sale_id=s.id
                AND p.status='legacy') AS legacy
            FROM sales s WHERE s.tenant_id=$1 AND s.branch_id=$2 AND s.id=$3 AND s.status=$4
            FOR UPDATE`,[...params,sale.status]);
        if (!row || row.legacy || row.customer_id !== sale.customerId || row.total_amount !== sale.totalAmount)
            return null;
        return (await this.client.query(`SELECT a.installment_id,sum(a.amount) AS amount
            FROM payment_allocations a JOIN payments p
                ON (p.tenant_id,p.sale_id,p.id)=(a.tenant_id,a.sale_id,a.payment_id)
            JOIN sales s ON (s.tenant_id,s.id)=(a.tenant_id,a.sale_id)
            WHERE a.tenant_id=$1 AND s.branch_id=$2 AND a.sale_id=$3 AND p.status='confirmed'
            GROUP BY a.installment_id`,params)).rows;
    }

    record(saleId, amount, key) {
        return this.one(`INSERT INTO payments(tenant_id,sale_id,received_by,amount,request_key,payment_date)
            SELECT tenant_id,id,$3,$5,$6,clock_timestamp() FROM sales
            WHERE tenant_id=$1 AND branch_id=$2 AND id=$4 AND status='approved'
            ON CONFLICT (tenant_id,received_by,request_key) DO NOTHING RETURNING *`,
            [...this.scope,saleId,amount,key]);
    }

    async confirm(payment, splits) {
        await this.client.query(`INSERT INTO payment_allocations(tenant_id,sale_id,payment_id,kind,installment_id,amount)
            SELECT p.tenant_id,p.sale_id,p.id,x.kind,x."installmentId",x.amount
            FROM payments p JOIN sales s ON s.id=p.sale_id AND s.tenant_id=p.tenant_id
            CROSS JOIN jsonb_to_recordset($5::jsonb) x(kind text,"installmentId" uuid,amount numeric)
            WHERE p.tenant_id=$1 AND s.branch_id=$2 AND p.received_by=$3 AND p.id=$4 AND p.status='recorded'`,
            [...this.scope,payment.id,JSON.stringify(splits)]);
        return this.one(`UPDATE payments p SET status='confirmed',confirmed_at=clock_timestamp()
            FROM sales s WHERE s.tenant_id=p.tenant_id AND s.id=p.sale_id AND p.tenant_id=$1
            AND s.branch_id=$2 AND p.received_by=$3 AND p.id=$4 AND p.status='recorded' RETURNING p.*`,
            [...this.scope,payment.id]);
    }

    void(id, reason) {
        return this.one(`UPDATE payments p SET status='voided',closed_at=clock_timestamp(),closed_by=$3,close_reason=$5
            FROM sales s WHERE s.tenant_id=p.tenant_id AND s.id=p.sale_id AND p.tenant_id=$1
            AND s.branch_id=$2 AND p.received_by=$3 AND p.id=$4 AND p.status='recorded' RETURNING p.*`,
            [...this.scope,id,reason]);
    }

    async custody(branchId=this.scope[1], operatorId=this.scope[2]) {
        const row = await this.one(`SELECT coalesce(sum(p.amount),0.00) AS custody
            FROM payments p JOIN sales s ON s.id=p.sale_id AND s.tenant_id=p.tenant_id
            WHERE p.tenant_id=$1 AND s.branch_id=$2 AND p.received_by=$3 AND p.status='confirmed'`,
            [this.scope[0],branchId,operatorId]);
        return row.custody;
    }
}
