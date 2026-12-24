import { IGuarantorRepository } from "../domain/IGuarantorRepository.js";

export class PostgresGuarantorRepository extends IGuarantorRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async find(tenant,personId,client = this.pool) {
        const result = await client.query(`SELECT id,established_at AS "establishedAt" FROM guarantors
            WHERE tenant_id=$1 AND person_id=$2`,[tenant,personId]);
        return result.rows[0];
    }

    async history(actor,personId) {
        const result = await this.pool.query(`SELECT sale_id AS "saleId",branch_id AS "branchId",
            approved_at AS "approvedAt" FROM sale_guarantors WHERE tenant_id=$1 AND person_id=$2
            AND ($3 OR branch_id=$4) ORDER BY approved_at,id`,
            [actor.tenantId,personId,actor.role==="OWNER",actor.branchId]);
        return result.rows;
    }

    async buyer(tenant,customerId,client) {
        const result = await client.query(`SELECT person_id FROM customers
            WHERE tenant_id=$1 AND id=$2 FOR SHARE`,[tenant,customerId]);
        return result.rows[0]?.person_id;
    }

    async establish(tenant,personId,saleId,client) {
        const result = await client.query(`INSERT INTO guarantors(tenant_id,person_id,first_sale_id)
            VALUES ($1,$2,$3) RETURNING id`,[tenant,personId,saleId]);
        return result.rows[0].id;
    }

    async participate(actor,personId,saleId,customerId,client) {
        const result = await client.query(`INSERT INTO sale_guarantors(tenant_id,person_id,sale_id,branch_id,approved_by,customer_id)
            VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (tenant_id,sale_id,person_id) DO NOTHING RETURNING id`,
            [actor.tenantId,personId,saleId,actor.branchId,actor.id,customerId]);
        return result.rows[0]?.id;
    }
}
