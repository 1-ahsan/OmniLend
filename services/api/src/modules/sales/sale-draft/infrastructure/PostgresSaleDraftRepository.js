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
            FROM (
                SELECT cnic_lookup,position FROM sale_draft_participants
                WHERE tenant_id=$1 AND draft_id IS DISTINCT FROM $3::uuid
                UNION ALL
                SELECT p.cnic_lookup,0 FROM sales s JOIN customers c
                  ON (c.tenant_id,c.id)=(s.tenant_id,s.customer_id)
                JOIN persons p ON (p.tenant_id,p.id)=(c.tenant_id,c.person_id)
                WHERE s.tenant_id=$1 AND s.status='approved' AND s.total_amount>0
                UNION ALL
                SELECT p.cnic_lookup,1 FROM sales s JOIN sale_guarantors g
                  ON (g.tenant_id,g.sale_id)=(s.tenant_id,s.id)
                JOIN persons p ON (p.tenant_id,p.id)=(g.tenant_id,g.person_id)
                WHERE s.tenant_id=$1 AND s.status='approved' AND s.total_amount>0
            ) roles WHERE cnic_lookup=ANY($2::bytea[]) GROUP BY cnic_lookup`, [this.tenant, lookups, sourceDraftId]);
        return new Map(rows.map(row => [row.cnic_lookup.toString("hex"), {
            customer: Number(row.customer), guarantor: Number(row.guarantor)
        }]));
    }

    async consumed(id) {
        // Historical draft-only installations have no source_draft_id yet.
        const result = await this.client.query(`SELECT FROM sales s WHERE tenant_id=$1 AND branch_id=$2
            AND to_jsonb(s)->>'source_draft_id'=$3::uuid::text LIMIT 1`,[this.tenant,this.branch,id]);
        return result.rowCount===1;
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
        return this.recordRequest(result.rows[0],key,fingerprint);
    }

    async recordRequest(saved,key,fingerprint) {
        await this.client.query(`INSERT INTO sale_draft_requests
            (tenant_id,draft_id,actor_id,request_key,fingerprint,version) VALUES ($1,$2,$3,$4,$5,$6)`,
            [this.tenant,saved.id,this.user,key,fingerprint,saved.version]);
        return saved;
    }

    // The caller holds a scoped lock on this draft through commit.
    async commercial(id) {
        const params = [this.tenant,id];
        const {rows:[terms]} = await this.client.query(`SELECT sale_mode AS mode, repayment_months AS months,
            requested_down_payment::text AS "requestedDownPayment",minimum_down_payment::text AS "minimumDownPayment"
            FROM sale_drafts WHERE tenant_id=$1 AND id=$2`,params);
        const {rows:items} = await this.client.query(`SELECT product_id AS "productId",
            inventory_unit_id AS "inventoryUnitId",selling_price::text AS "sellingPrice"
            FROM sale_draft_items WHERE tenant_id=$1 AND draft_id=$2 ORDER BY position`,params);
        return {...terms,items};
    }

    async activeProducts(items) {
        const ids = [...new Set(items.map(item=>item.productId))];
        const result = await this.client.query(`SELECT id FROM products
            WHERE tenant_id=$1 AND id=ANY($2::uuid[]) AND is_active ORDER BY id FOR SHARE`,[this.tenant,ids]);
        return result.rowCount===ids.length;
    }

    async saveCommercial(id,input,quote,profiles,key,fingerprint) {
        const {rows:[saved]} = await this.client.query(`UPDATE sale_drafts SET sale_mode=$4,
            repayment_months=$5,requested_down_payment=$6,minimum_down_payment=$7,
            version=version+1,updated_at=clock_timestamp()
            WHERE tenant_id=$1 AND id=$2 AND branch_id=$3 RETURNING id,number,version`,
            [this.tenant,id,this.branch,input.mode,input.months,input.downPayment,quote?.minimumDownPayment]);
        for (const row of profiles) {
            await this.client.query(`UPDATE sale_draft_participants SET encrypted=$4,encryption_version=$5
                WHERE tenant_id=$1 AND draft_id=$2 AND position=$3`,
                [this.tenant,id,row.position,row.encrypted,row.encryptionVersion]);
        }
        await this.client.query("DELETE FROM sale_draft_items WHERE tenant_id=$1 AND draft_id=$2",[this.tenant,id]);
        if (input.items.length) {
            await this.client.query(`INSERT INTO sale_draft_items
                (tenant_id,draft_id,position,product_id,inventory_unit_id,selling_price)
                SELECT $1,$2,ord,product,unit,price FROM
                unnest($3::uuid[],$4::uuid[],$5::numeric[]) WITH ORDINALITY AS i(product,unit,price,ord)`,
                [this.tenant,id,input.items.map(i=>i.productId),input.items.map(i=>i.inventoryUnitId),
                    input.items.map((_,index)=>quote?.items[index].sellingPrice ?? null)]);
        }
        return this.recordRequest(saved,key,fingerprint);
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
        const result = await this.client.query(`DELETE FROM sale_drafts d
            WHERE tenant_id=$1 AND branch_id=$2 AND id=$3 RETURNING to_jsonb(d)->>'sale_mode' AS mode`,
            [this.tenant,this.branch,id]);
        return result.rows[0]?.mode;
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
