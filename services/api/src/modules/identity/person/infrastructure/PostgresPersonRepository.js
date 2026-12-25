import { authenticationContext } from "../../../../system-foundations/authentication/infrastructure/authenticationContext.js";
import { IPersonRepository } from "../domain/IPersonRepository.js";
import { check } from "../domain/Person.js";

const projection = `p.id,p.name,p.phone,p.address,p.email,p.income,p.occupation,p.version,
    p.father_name AS "fatherName",p.alternate_phone AS "alternatePhone",
    p.living_situation AS "livingSituation",p.education_level AS "educationLevel",
    p.marital_status AS "maritalStatus",p.cnic_encrypted AS encrypted,
    p.encryption_version AS "encryptionVersion",p.cnic_lookup AS lookup`;

export class PostgresPersonRepository extends IPersonRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async allowed(actor, permission, client = this.pool) {
        const result = await client.query(`SELECT 1 ${authenticationContext}
            AND u.id=$1 AND u.tenant_id=$2 AND r.name=$3 AND NOT u.must_change_password
            AND e.branch_id IS NOT DISTINCT FROM $4::uuid AND u.employee_id IS NOT DISTINCT FROM $5::uuid
            AND EXISTS (SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                WHERE rp.role_id=r.id AND p.code=$6)`,
            [actor.id,actor.tenantId,actor.role,actor.branchId ?? null,actor.employeeId ?? null,permission]);
        return result.rowCount === 1;
    }

    async guardApproval(actor, client) {
        // SAVEPOINT rejects autocommit callers before any writes.
        await client.query("SAVEPOINT person_approval_scope");
        await client.query("RELEASE SAVEPOINT person_approval_scope");
        const tenant = await client.query("SELECT status,deleted_at FROM tenants WHERE id=$1 FOR UPDATE",[actor.tenantId]);
        const branch = await client.query("SELECT status,deleted_at FROM branches WHERE tenant_id=$1 AND id=$2 FOR SHARE",
            [actor.tenantId,actor.branchId]);
        check(["active","trial"].includes(tenant.rows[0]?.status) && !tenant.rows[0].deleted_at
            && branch.rows[0]?.status === "active" && !branch.rows[0].deleted_at,403,"Approval unavailable");
    }

    async checkKeys(checks, client = this.pool, register = false) {
        for (const values of checks) {
            if (register) await client.query(`INSERT INTO person_key_checks VALUES ($1,$2,$3)
                ON CONFLICT DO NOTHING`,values);
            const result = await client.query(`SELECT fingerprint=$3 AS valid FROM person_key_checks
                WHERE purpose=$1 AND version=$2`,values);
            check(result.rows[0]?.valid || (!register && !result.rowCount),503,"Identity protection unavailable");
        }
    }

    async lockPeople(tenant,ids,client,shared=false) {
        const result = await client.query(`SELECT ${projection} FROM persons p WHERE p.tenant_id=$1
            AND p.id=ANY($2::uuid[]) ORDER BY p.id FOR ${shared ? "SHARE" : "UPDATE"}`,[tenant,ids]);
        check(result.rowCount===ids.length,404,"Person unavailable");
        return result.rows;
    }

    async updateApprovedProfile(actor,row,p,client) {
        const result = await client.query(`UPDATE persons SET name=$4,father_name=$5,phone=$6,alternate_phone=$7,
            email=$8,address=$9,income=$10,occupation=$11,living_situation=$12,education_level=$13,
            marital_status=$14,updated_by=$15,updated_at=clock_timestamp(),version=version+1
            WHERE tenant_id=$1 AND id=$2 AND version=$3 RETURNING version`,
            [actor.tenantId,row.id,row.version,p.name,p.fatherName,p.phone,p.alternatePhone,p.email,p.address,
                p.income,p.occupation,p.livingSituation,p.educationLevel,p.maritalStatus,actor.id]);
        check(result.rowCount===1,409,"Identity review required");
        return result.rows[0].version;
    }

    async find(tenant,{id,lookup},client = this.pool) {
        const result = await client.query(`SELECT ${projection} FROM persons p
            WHERE p.tenant_id=$1 AND ${id ? "p.id" : "p.cnic_lookup"}=$2`,[tenant,id ?? lookup]);
        return result.rows[0];
    }

    async search(tenant,{name,relationship,limit,offset}) {
        // Select only the requested relationship so ordinary searches also work before 045.
        let filter = "";
        if (relationship === "customer")
            filter = "AND EXISTS (SELECT FROM customers c WHERE c.tenant_id=p.tenant_id AND c.person_id=p.id)";
        if (relationship === "guarantor")
            filter = "AND EXISTS (SELECT FROM guarantors g WHERE g.tenant_id=p.tenant_id AND g.person_id=p.id)";
        const result = await this.pool.query(`SELECT p.id,p.name,p.phone FROM persons p
            WHERE p.tenant_id=$1 AND starts_with(lower(p.name),lower($2)) ${filter}
            ORDER BY lower(p.name),p.id LIMIT $3 OFFSET $4`,[tenant,name,limit,offset]);
        return result.rows;
    }

    async insert(actor,id,p,encrypted,version,lookup,client) {
        await client.query(`INSERT INTO persons(id,tenant_id,created_by,name,cnic_encrypted,encryption_version,
            cnic_lookup,phone,address,father_name,alternate_phone,email,income,occupation,living_situation,
            education_level,marital_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
            [id,actor.tenantId,actor.id,p.name,encrypted,version,lookup,p.phone,p.address,p.fatherName,
                p.alternatePhone,p.email,p.income,p.occupation,p.livingSituation,p.educationLevel,p.maritalStatus]);
    }
}
