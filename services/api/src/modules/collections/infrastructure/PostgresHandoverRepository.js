const fields = `id,branch_id AS "branchId",operator_id AS "operatorId",manager_id AS "managerId",
    manager_initiated AS "managerInitiated",handed_over_at AS "handedOverAt",amount,counted_amount AS "countedAmount",status,initiated_at AS "initiatedAt",decided_at AS "decidedAt"`;
const scope = `tenant_id=$1 AND ($2::uuid IS NULL OR branch_id=$2)
    AND ($3::uuid IS NULL OR operator_id=$3)`;

export class PostgresHandoverRepository {
    constructor(actor, client) {
        this.client = client;
        this.requester = actor.role==="MANAGER" ? actor.employeeId : null;
        this.scope = [actor.tenantId, actor.role === "OWNER" ? null : actor.branchId,
            actor.role === "DATA_OPERATOR" ? actor.employeeId : null];
    }

    async one(sql, args) {
        return (await this.client.query(sql,args)).rows[0];
    }

    async history(limit, offset) {
        return (await this.client.query(`SELECT ${fields} FROM cash_handovers WHERE ${scope}
            ORDER BY initiated_at DESC,id DESC LIMIT $4 OFFSET $5`,[...this.scope,limit,offset])).rows;
    }

    find(id, lock=false) {
        return this.one(`SELECT ${fields} FROM cash_handovers WHERE ${scope} AND id=$4
            ${lock ? "FOR UPDATE" : ""}`,[...this.scope,id]);
    }

    replay(key,operatorId) {
        if (this.requester) return this.one(`SELECT ${fields} FROM cash_handovers
            WHERE tenant_id=$1 AND branch_id=$2 AND manager_id=$3 AND request_key=$4 AND manager_initiated`,
            [...this.scope.slice(0,2),this.requester,key]);
        return this.one(`SELECT ${fields} FROM cash_handovers WHERE ${scope} AND request_key=$4`,
            [...this.scope.slice(0,2),operatorId,key]);
    }

    operator(id) {
        return this.one(`SELECT id FROM employees WHERE tenant_id=$1 AND branch_id=$2 AND id=$3
            AND role='operator' AND employment_status='active' FOR SHARE`,[...this.scope.slice(0,2),id]);
    }

    acknowledge(id) {
        return this.one(`UPDATE cash_handovers SET handed_over_at=clock_timestamp()
            WHERE ${scope} AND id=$4 AND manager_initiated AND status='pending'
            AND handed_over_at IS NULL RETURNING ${fields}`,[...this.scope,id]);
    }

    manager(id) {
        return this.one(`SELECT id FROM employees WHERE tenant_id=$1 AND branch_id=$2 AND id=$3
            AND role='manager' AND employment_status='active' FOR SHARE`,[this.scope[0],this.scope[1],id]);
    }

    async balance(branchId, id, manager=false) {
        const args = [this.scope[0],branchId,id];
        // Historical custody stays with the employee and original branch after reassignment.
        const totals = manager
            ? `SELECT coalesce(sum(amount),0.00) AS custody,0.00 AS reserved,coalesce(sum(amount),0.00) AS available
                FROM cash_handovers WHERE tenant_id=$1 AND branch_id=$2 AND manager_id=$3 AND status='confirmed'`
            : "SELECT * FROM operator_cash($1,$2,$3)";
        return this.one(`SELECT c.* FROM (${totals}) c WHERE c.custody<>0 OR EXISTS
            (SELECT FROM employees WHERE tenant_id=$1 AND branch_id=$2 AND id=$3 AND role=$4)`,
            [...args,manager ? "manager" : "operator"]);
    }

    reserve(operatorId,managerId,amount,key,requested) {
        return this.one(`INSERT INTO cash_handovers(tenant_id,branch_id,operator_id,manager_id,amount,request_key,manager_initiated)
            SELECT $1,$2,$3,$4,$5,$6,$7 FROM operator_cash($1,$2,$3) WHERE available >= $5
            ON CONFLICT DO NOTHING RETURNING ${fields}`,
            [...this.scope.slice(0,2),operatorId,managerId,amount,key,requested]);
    }

    finish(id,status,countedAmount) {
        return this.one(`UPDATE cash_handovers SET status=$5,counted_amount=$6,decided_at=clock_timestamp()
            WHERE ${scope} AND id=$4 AND status='pending' RETURNING ${fields}`,
            [...this.scope,id,status,countedAmount]);
    }
}
