import { ICustomerRepository } from "../domain/ICustomerRepository.js";

export class PostgresCustomerRepository extends ICustomerRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async find(tenant,{id,personId},client = this.pool) {
        const result = await client.query(`SELECT c.id,c.person_id AS "personId",
            c.established_at AS "establishedAt",c.established_branch_id AS "branchId"
            FROM customers c JOIN sales s ON (s.tenant_id,s.id,s.customer_id)=(c.tenant_id,c.established_sale_id,c.id)
            WHERE c.tenant_id=$1 AND ${id ? "c.id" : "c.person_id"}=$2 AND c.person_id IS NOT NULL`,
            [tenant,id ?? personId]);
        return result.rows[0];
    }

    async establish(actor,personId,saleId,client) {
        const result = await client.query(`INSERT INTO customers(tenant_id,person_id,name,established_by,
            established_branch_id,established_sale_id,established_at)
            SELECT tenant_id,id,name,$3,$4,$5,clock_timestamp() FROM persons WHERE tenant_id=$1 AND id=$2
            RETURNING id`,[actor.tenantId,personId,actor.id,actor.branchId,saleId]);
        return result.rows[0].id;
    }
}
