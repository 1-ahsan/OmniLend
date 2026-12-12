
import IBranchRepository from "../../Domain/repositories/IBranchRepository.js";

export default class PostgresBranchRepository extends IBranchRepository {
    constructor(pool) {
        super();
        this.pool = pool;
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

        const result = await client.query(query, values);

        return result.rows[0];
    }

}
