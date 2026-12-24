import { IPersonCorrectionRepository } from "../domain/IPersonCorrectionRepository.js";
import { check } from "../domain/Person.js";

const columns = `id,branch_id AS "branchId",person_id AS "personId",requested_by AS "requestedBy",
    requested_at AS "requestedAt",updated_at AS "updatedAt",updated_by AS "updatedBy",
    status,version,person_version AS "personVersion",resolved_by AS "resolvedBy",
    resolved_at AS "resolvedAt",reason_code AS "reasonCode"`;

export class PostgresPersonCorrectionRepository extends IPersonCorrectionRepository {
    constructor(actor,client) {
        super();
        this.client = client;
        this.tenant = actor.tenantId;
        this.actor = actor;
        this.scope = [actor.tenantId,actor.role==="OWNER" ? null : actor.branchId];
    }

    async lockScope() {
        const tenant = await this.client.query("SELECT status,deleted_at FROM tenants WHERE id=$1 FOR SHARE",[this.tenant]);
        const branch = await this.client.query("SELECT status,deleted_at FROM branches WHERE tenant_id=$1 AND id=$2 FOR SHARE",
            [this.tenant,this.actor.branchId]);
        check(["active","trial"].includes(tenant.rows[0]?.status) && !tenant.rows[0].deleted_at &&
            branch.rows[0]?.status==="active" && !branch.rows[0].deleted_at,403,"Branch unavailable");
    }

    async create(person) {
        return (await this.client.query(`INSERT INTO person_correction_requests
            (tenant_id,branch_id,person_id,requested_by,updated_by,person_version)
            VALUES ($1,$2,$3,$4,$4,$5) RETURNING ${columns}`,
            [this.tenant,this.actor.branchId,person.id,this.actor.id,person.version])).rows[0];
    }

    async list(status,limit,offset) {
        return (await this.client.query(`SELECT ${columns} FROM person_correction_requests
            WHERE tenant_id=$1 AND ($2::uuid IS NULL OR branch_id=$2)
            AND ($3::text IS NULL OR status=$3)
            ORDER BY requested_at DESC,id LIMIT $4 OFFSET $5`,[...this.scope,status,limit,offset])).rows;
    }

    async find(id,lock=false) {
        return (await this.client.query(`SELECT ${columns} FROM person_correction_requests
            WHERE tenant_id=$1 AND ($2::uuid IS NULL OR branch_id=$2)
            AND id=$3 ${lock ? "FOR UPDATE" : ""}`,
            [...this.scope,id])).rows[0];
    }

    async pendingPeople(branchId) {
        // Pre-048 installations have no correction workflow.
        const schema = await this.client.query("SELECT to_regclass('person_correction_requests') AS requests");
        if (!schema.rows[0].requests) return [];
        const result = await this.client.query(`SELECT person_id FROM person_correction_requests
            WHERE tenant_id=$1 AND branch_id=$2 AND status='pending' ORDER BY person_id`,[this.tenant,branchId]);
        return result.rows.map(row => row.person_id);
    }

    async lockPending(branchId) {
        return (await this.client.query(`SELECT ${columns} FROM person_correction_requests
            WHERE tenant_id=$1 AND branch_id=$2 AND status='pending' ORDER BY person_id,id FOR UPDATE`,
            [this.tenant,branchId])).rows;
    }

    async pending(ids) {
        return (await this.client.query(`SELECT FROM person_correction_requests
            WHERE tenant_id=$1 AND person_id=ANY($2::uuid[]) AND status='pending' LIMIT 1`,
            [this.tenant,ids])).rowCount>0;
    }

    async savePayload(id,encrypted,version) {
        await this.client.query(`INSERT INTO person_correction_payloads
            (tenant_id,request_id,encrypted_payload,encryption_version) VALUES ($1,$2,$3,$4)
            ON CONFLICT (tenant_id,request_id) DO UPDATE SET encrypted_payload=excluded.encrypted_payload,
            encryption_version=excluded.encryption_version`,[this.tenant,id,encrypted,version]);
    }

    async payload(id) {
        return (await this.client.query(`SELECT encrypted_payload AS encrypted,encryption_version AS version
            FROM person_correction_payloads WHERE tenant_id=$1 AND request_id=$2`,[this.tenant,id])).rows[0];
    }

    async advance(r,status,reason=null) {
        const result = await this.client.query(`UPDATE person_correction_requests SET status=$5,
            version=version+1,updated_by=$4,updated_at=clock_timestamp(),reason_code=$6,
            resolved_by=CASE WHEN $5='pending' THEN NULL ELSE $4::uuid END,
            resolved_at=CASE WHEN $5='pending' THEN NULL ELSE clock_timestamp() END
            WHERE tenant_id=$1 AND branch_id=$2 AND id=$3 AND version=$7 AND status='pending'
            RETURNING ${columns}`,[this.tenant,r.branchId,r.id,this.actor.id,status,reason,r.version]);
        check(result.rowCount===1,409,"Review the latest correction");
        return result.rows[0];
    }

    async reviewed(request) {
        const result = await this.client.query(`SELECT FROM audit_logs
            WHERE tenant_id=$1 AND branch_id=$2 AND actor_user_id=$3 AND entity_type='person_correction'
            AND entity_id=$4 AND action='person.correction_review_viewed' AND new_values->>'version'=$5 LIMIT 1`,
            [this.tenant,this.actor.branchId,this.actor.id,request.id,String(request.version)]);
        return result.rowCount===1;
    }

    async clear(id) {
        const result = await this.client.query("DELETE FROM person_correction_payloads WHERE tenant_id=$1 AND request_id=$2",
            [this.tenant,id]);
        check(result.rowCount===1,409,"Missing proposal");
    }
}
