import { IVendorLedgerRepository } from "../domain/IVendorLedgerRepository.js";
import { check } from "../domain/vendor-payment.js";

// Preserve PostgreSQL numeric strings and return an accurate count even beyond the last page.
export async function readPage(repo,{page,limit,offset},query,args) {
    const rows=await repo.rows(`WITH filtered AS MATERIALIZED (${query})
        SELECT counts.total_count,results.* FROM (SELECT count(*)::int total_count FROM filtered) counts
        LEFT JOIN LATERAL (SELECT * FROM filtered LIMIT $${args.length+2} OFFSET $${args.length+3}) results ON true`,
        [...args,limit,offset]);
    const total=rows[0].total_count;
    const data=rows.filter(row=>row.id).map(({total_count,...item})=>item);
    return {data,pagination:{page,limit,total,totalPages:Math.ceil(total/limit)}};
}

export class PostgresVendorLedgerRepository extends IVendorLedgerRepository {
    constructor(client,actor) {
        super();
        this.client=client;
        this.actor=actor;
    }

    async rows(sql,args) {
        return (await this.client.query(sql,[this.actor.tenantId,...args])).rows;
    }

    async post(source,event,amount) {
        const purchase=event.startsWith("purchase");
        await this.rows(`INSERT INTO vendor_ledger_entries(tenant_id,vendor_id,branch_id,purchase_id,vendor_payment_id,
            source_version,entry_type,debit,credit,transaction_date,description,created_by)
            VALUES($1,$2,$3,$4,$5,$6,$7,greatest(-$8::numeric,0),greatest($8::numeric,0),coalesce($9,now()),$10,$11)`,
            [source.vendorId,source.branchId,purchase?source.id:null,purchase?null:source.id,source.version,event,
                amount,purchase?event==="purchase_received"?source.receivedAt:null:source.paymentDate,
                source.referenceNumber,this.actor.id]);
    }

    async postReturn(doc) {
        // The existing ledger keys purchase postings by purchase, type and source sequence.
        const [entry]=await this.rows(`INSERT INTO vendor_ledger_entries(tenant_id,vendor_id,branch_id,purchase_id,
            source_version,entry_type,debit,transaction_date,description,created_by,purchase_return_id)
            SELECT tenant_id,vendor_id,branch_id,purchase_id,
                (SELECT count(*)+1 FROM vendor_ledger_entries WHERE tenant_id=$1 AND purchase_id=$3 AND entry_type='purchase_return'),
                'purchase_return',total_amount,approved_at,reference_number,approved_by,id
            FROM purchase_returns WHERE tenant_id=$1 AND id=$2 AND purchase_id=$3 AND status='approved'
                AND approved_by=$4 AND branch_id=$5 RETURNING id`,
            [doc.id,doc.purchaseId,this.actor.id,this.actor.branchId]);
        check(entry,409,"Missing return posting");
        return entry.id;
    }

    async reverse(payment) {
        const rows=await this.rows(`INSERT INTO vendor_ledger_entries(tenant_id,vendor_id,branch_id,vendor_payment_id,
            source_version,entry_type,credit,transaction_date,description,created_by,reversal_of)
            SELECT tenant_id,vendor_id,branch_id,vendor_payment_id,$3,'payment_reversal',debit,transaction_date,description,$4,id
            FROM vendor_ledger_entries e WHERE tenant_id=$1 AND vendor_payment_id=$2 AND debit>0
            AND NOT EXISTS(SELECT FROM vendor_ledger_entries r WHERE r.reversal_of=e.id) RETURNING id`,
            [payment.id,payment.version,this.actor.id]);
        check(rows.length===1,409,"Expected one effective payment");
    }

    async balance(vendorId,branchId) {
        const [summary]=await this.rows(`WITH totals AS (
            SELECT branch_id,obligation purchases,0 paid,outstanding,0 available,approved_return_value(tenant_id,id) returned FROM vendor_purchase_balances
            WHERE tenant_id=$1 AND vendor_id=$2 AND ($3::uuid IS NULL OR branch_id=$3)
            UNION ALL
            SELECT branch_id,0,paid,0,available,0 FROM vendor_payment_balances
            WHERE tenant_id=$1 AND vendor_id=$2 AND ($3::uuid IS NULL OR branch_id=$3)
        ), branches AS (
            SELECT branch_id AS "branchId",sum(outstanding)::text outstanding,sum(available)::text advance,
                sum(purchases-paid)::text AS "netPayable" FROM totals GROUP BY branch_id
        )
        SELECT coalesce(sum(purchases+returned),0.00) AS "totalPurchases",coalesce(sum(returned),0.00) AS "totalReturns",
            coalesce(sum(purchases+returned),0.00) AS "grossPurchases",coalesce(sum(purchases),0.00) AS "effectiveObligation",coalesce(sum(paid),0.00) AS "totalPayments",
            coalesce(sum(outstanding),0.00) AS "grossOutstanding",coalesce(sum(available),0.00) AS "availableAdvance",
            coalesce(sum(purchases-paid),0.00) AS "netPayable",
            coalesce((SELECT json_agg(branches ORDER BY "branchId") FROM branches),'[]') branches FROM totals`,[vendorId,branchId]);
        return {vendorId,...summary};
    }

    async list(operation,{vendorId,branchId,from,to,entryType},pagination) {
        const scope="tenant_id=$1 AND vendor_id=$2 AND ($3::uuid IS NULL OR branch_id=$3)";
        if (operation==="ledger") return readPage(this,pagination,`SELECT * FROM (
            SELECT id,transaction_date AS "transactionDate",entry_type AS "entryType",description,branch_id AS "branchId",
                purchase_id AS "purchaseId",purchase_return_id AS "purchaseReturnId",vendor_payment_id AS "paymentId",debit,credit,reversal_of AS "reversalOf",
                sum(credit-debit) OVER(ORDER BY transaction_date,created_at,id) AS "runningBalance",created_at AS "postedAt"
            FROM vendor_ledger_entries WHERE ${scope}) entries
            WHERE ($4::date IS NULL OR "transactionDate">=$4::date)
            AND ($5::date IS NULL OR "transactionDate"<$5::date+1)
            AND ($6::text IS NULL OR "entryType"=$6)
            ORDER BY "transactionDate" DESC,"postedAt" DESC,id DESC`,[vendorId,branchId,from,to,entryType]);
        const advance=operation==="advances";
        return readPage(this,pagination,`SELECT id,branch_id AS "branchId",reference_number AS "referenceNumber",
            ${advance?'payment_date AS "paymentDate",available AS "availableAdvance"':'purchase_date::text AS "purchaseDate",outstanding'}
            FROM ${advance?"vendor_payment_balances":"vendor_purchase_balances"}
            WHERE ${scope} AND ${advance?"available":"outstanding"}>0 ORDER BY 4,id`,[vendorId,branchId]);
    }
}
