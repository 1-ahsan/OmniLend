import Employee from "../../domain/entities/Employee.js";

export default class PostgresTransferRepository {
    constructor(pool) { this.pool=pool; }

    async schedule(a,e,branch,designation,effective,reason,c) {
        const result=await c.query(`INSERT INTO employee_transfers
            (tenant_id,employee_id,source_branch_id,destination_branch_id,source_designation_id,
             destination_designation_id,effective_at,reason,requested_by)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
            [a.tenantId,e.id,e.branch_id,branch,e.designation_id,designation,effective,reason,a.id]);
        return result.rows[0];
    }

    async cancel(a,employee,id,c) {
        const result=await c.query(`UPDATE employee_transfers SET status='cancelled',cancelled_by=$3,
            cancelled_at=clock_timestamp() WHERE tenant_id=$1 AND employee_id=$2 AND status='pending'
            AND ($4::uuid IS NULL OR id=$4) RETURNING *`,[a.tenantId,employee,a.id,id]);
        return result.rows[0];
    }

    async due() {
        return (await this.pool.query(`SELECT x.id,x.tenant_id FROM employee_transfers x
            JOIN tenants t ON t.id=x.tenant_id
            WHERE x.status='pending' AND x.effective_at<=statement_timestamp()
              AND t.status IN ('active','trial') AND t.deleted_at IS NULL
            ORDER BY x.effective_at,x.id`)).rows;
    }

    async claim(key,c) {
        return (await c.query(`SELECT * FROM employee_transfers WHERE tenant_id=$1 AND id=$2
            AND status='pending' AND effective_at<=statement_timestamp() FOR UPDATE SKIP LOCKED`,
            [key.tenant_id,key.id])).rows[0];
    }

    async finish(t,failure,c) {
        const result=await c.query(`UPDATE employee_transfers SET status=$3,processed_at=clock_timestamp(),
            failure_reason=$4 WHERE tenant_id=$1 AND id=$2 AND status='pending' RETURNING *`,
            [t.tenant_id,t.id,failure?"failed":"completed",failure]);
        Employee.require(result.rowCount,"Transfer unavailable");
        return result.rows[0];
    }
}
