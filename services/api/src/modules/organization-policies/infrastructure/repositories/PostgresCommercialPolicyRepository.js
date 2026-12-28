import ICommercialPolicyRepository from "../../domain/repositories/ICommercialPolicyRepository.js";

// Only module-owned identifiers are interpolated. All request values are bound.
const definitions = {
    "commercial-pricing": {
        table: "commercial_pricing_policies",
        columns: { minimumCashMarkupPercent: "cash_markup", minimumInstallmentMarkupPercent: "installment_markup",
            minimumDownPaymentPercent: "down_payment" }
    },
    "installment-duration": {
        table: "installment_duration_policies",
        columns: { minimumMonths: "minimum_months", maximumMonths: "maximum_months" }
    }
};

export default class PostgresCommercialPolicyRepository extends ICommercialPolicyRepository {
    constructor(resource) {
        super();
        const { table, columns } = definitions[resource];
        this.table = table;
        this.keys = Object.keys(columns);
        this.columns = Object.values(columns).join(",");
        this.fields = `id,created_by AS "createdBy",
            to_char(effective_from AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "effectiveFrom",
            to_char(effective_to AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "effectiveTo",
            ${this.keys.map(key => `${columns[key]} AS "${key}"`).join(",")}`;
    }

    async current(tenant, client) {
        return (await client.query(`SELECT ${this.fields} FROM ${this.table}
            WHERE tenant_id=$1 AND effective_to IS NULL`, [tenant])).rows[0] ?? null;
    }

    async history(tenant, page, limit, client) {
        return (await client.query(`SELECT ${this.fields} FROM ${this.table}
            WHERE tenant_id=$1 ORDER BY effective_from DESC LIMIT $2 OFFSET $3`,
            [tenant,limit,(page-1)*limit])).rows;
    }

    async publish(actor, previous, data, client) {
        const values = this.keys.map(key => data[key]);
        const params = values.map((_,i) => "$" + (i+4)).join(",");
        return (await client.query(`WITH closed AS (
            UPDATE ${this.table} SET effective_to =
                greatest(clock_timestamp(),effective_from + interval '1 microsecond')
            WHERE tenant_id=$1 AND id=$2 AND effective_to IS NULL RETURNING effective_to
        )
        INSERT INTO ${this.table}(tenant_id,created_by,effective_from,${this.columns})
        SELECT $1,$3,coalesce((SELECT effective_to FROM closed),clock_timestamp()),${params}
        WHERE $2::uuid IS NULL OR EXISTS (SELECT FROM closed)
        RETURNING ${this.fields}`, [actor.tenantId,previous?.id,actor.id,...values])).rows[0];
    }
}
