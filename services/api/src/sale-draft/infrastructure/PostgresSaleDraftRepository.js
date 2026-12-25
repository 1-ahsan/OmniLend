import { ISaleDraftRepository } from "../domain/ISaleDraftRepository.js";

const columns = `d.id,d.branch_id AS "branchId",d.created_by AS "createdBy",
    d.created_at AS "createdAt",d.updated_at AS "updatedAt",d.number,d.version`;

export class PostgresSaleDraftRepository extends ISaleDraftRepository {
    constructor(actor,client) {
        super();
        this.client = client;
        this.tenant = actor.tenantId;
        this.branch = actor.role === "OWNER" ? null : actor.branchId;
        this.user = actor.id;
    }

    async lockBranch() {
        const tenant = await this.client.query("SELECT status,deleted_at FROM tenants WHERE id=$1 FOR UPDATE",[this.tenant]);
        const branch = await this.client.query("SELECT status,deleted_at FROM branches WHERE tenant_id=$1 AND id=$2 FOR SHARE",
            [this.tenant,this.branch]);
        return ["active","trial"].includes(tenant.rows[0]?.status) && !tenant.rows[0].deleted_at
            && branch.rows[0]?.status === "active" && !branch.rows[0].deleted_at;
    }

    async list(limit,offset) {
        return (await this.client.query(`SELECT ${columns} FROM sale_drafts d
            WHERE tenant_id=$1 AND ($2::uuid IS NULL OR branch_id=$2)
            ORDER BY number DESC LIMIT $3 OFFSET $4`,[this.tenant,this.branch,limit,offset])).rows;
    }

    async find(id,write) {
        return (await this.client.query(`SELECT ${columns} FROM sale_drafts d
            WHERE tenant_id=$1 AND ($2::uuid IS NULL OR branch_id=$2) AND id=$3
            FOR ${write ? "UPDATE" : "SHARE"}`,[this.tenant,this.branch,id])).rows[0];
    }

    // Participation spans all branches, including inactive branches with saved drafts.
    async counts(lookups, sourceDraftId) {
        const { rows } = await this.client.query(`SELECT cnic_lookup,
            count(*) FILTER (WHERE position=0) AS customer,
            count(*) FILTER (WHERE position>0) AS guarantor
            FROM sale_draft_participants WHERE tenant_id=$1 AND cnic_lookup=ANY($2::bytea[])
              AND draft_id IS DISTINCT FROM $3::uuid GROUP BY cnic_lookup`, [this.tenant, lookups, sourceDraftId]);
        return new Map(rows.map(row => [row.cnic_lookup.toString("hex"), {
            customer: Number(row.customer), guarantor: Number(row.guarantor)
        }]));
    }

    async participants(id) {
        return (await this.client.query(`SELECT position,person_id AS "personId",cnic_lookup AS lookup,
            encrypted,encryption_version AS "encryptionVersion" FROM sale_draft_participants
            WHERE tenant_id=$1 AND draft_id=$2 ORDER BY position`,[this.tenant,id])).rows;
    }

    async replay(key) {
        return (await this.client.query(`SELECT d.id,d.number,r.version,r.fingerprint
            FROM sale_draft_requests r JOIN sale_drafts d ON d.tenant_id=r.tenant_id AND d.id=r.draft_id
            WHERE r.tenant_id=$1 AND r.actor_id=$2 AND r.request_key=$3 AND d.branch_id=$4`,
            [this.tenant,this.user,key,this.branch])).rows[0];
    }

    async save(id,rows,key,fingerprint,creating) {
        const values = [this.tenant,id,this.branch];
        let result;
        if (creating) {
            result = await this.client.query(`WITH counter AS (
                INSERT INTO sale_draft_counters VALUES ($1,1) ON CONFLICT (tenant_id)
                DO UPDATE SET last_number=sale_draft_counters.last_number+1 RETURNING last_number)
                INSERT INTO sale_drafts(tenant_id,id,branch_id,created_by,number)
                SELECT $1,$2,$3,$4,last_number FROM counter RETURNING id,number,version`,[...values,this.user]);
        } else {
            result = await this.client.query(`UPDATE sale_drafts SET version=version+1,updated_at=clock_timestamp()
                WHERE tenant_id=$1 AND id=$2 AND branch_id=$3 RETURNING id,number,version`,values);
            await this.client.query("DELETE FROM sale_draft_participants WHERE tenant_id=$1 AND draft_id=$2",
                [this.tenant,id]);
        }
        for (const row of rows) {
            await this.client.query(`INSERT INTO sale_draft_participants
                (tenant_id,draft_id,position,cnic_lookup,person_id,encrypted,encryption_version)
                VALUES ($1,$2,$3,$4,$5,$6,$7)`,
                [this.tenant,id,row.position,row.lookup,row.personId,row.encrypted,row.encryptionVersion]);
        }
        await this.client.query(`INSERT INTO sale_draft_requests
            (tenant_id,draft_id,actor_id,request_key,fingerprint,version) VALUES ($1,$2,$3,$4,$5,$6)`,
            [this.tenant,id,this.user,key,fingerprint,result.rows[0].version]);
        return result.rows[0];
    }

    async discardBranchDrafts(branchId) {
        if (this.client.getTransactionStatus?.() !== "T") {
            throw new Error("Branch draft cleanup requires an active transaction");
        }
        const result = await this.client.query("DELETE FROM sale_drafts WHERE tenant_id=$1 AND branch_id=$2",
            [this.tenant, branchId]);
        return result.rowCount;
    }

    async discard(id) {
        await this.client.query("DELETE FROM sale_drafts WHERE tenant_id=$1 AND branch_id=$2 AND id=$3",
            [this.tenant,this.branch,id]);
    }
}

// Only the draft-specific AuditLogService instance receives this destination.
export class DraftAuditRepository {
    async create(event,client) {
        const {tenantId,entityId,actorUserId,action,oldValues,newValues} = event;
        await client.query(`INSERT INTO sale_draft_audit
            (tenant_id,draft_id,actor_id,action,old_values,new_values) VALUES ($1,$2,$3,$4,$5,$6)`,
            [tenantId,entityId,actorUserId,action,oldValues,newValues]);
    }
}
