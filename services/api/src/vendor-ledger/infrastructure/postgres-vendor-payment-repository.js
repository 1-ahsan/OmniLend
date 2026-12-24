import { readPage } from "./postgres-vendor-ledger-repository.js";
import { IVendorPaymentRepository } from "../domain/IVendorPaymentRepository.js";
import { check } from "../domain/vendor-payment.js";
import { authenticationContext } from "../../security/authentication/infrastructure/repositories/PostgresAuthRepository.js";

const projection=`p.id,p.reference_number AS "referenceNumber",p.status,p.version,p.amount,
 p.vendor_id AS "vendorId",p.branch_id AS "branchId",p.created_by AS "createdBy",
 p.approved_by AS "approvedBy",p.approved_at AS "approvedAt",p.submitted_at AS "submittedAt",
 p.rejected_by AS "rejectedBy",p.rejection_reason AS "rejectionReason",
 p.payment_date AS "paymentDate",p.payment_method AS "paymentMethod",p.reference,p.notes`;

export class PostgresVendorPaymentRepository extends IVendorPaymentRepository {
    constructor(client,actor) {
        super();
        this.client=client;
        this.actor=actor;
        this.tenant=actor.tenantId;
        this.branch=actor.role==="OWNER"?null:actor.branchId;
        this.creator=actor.role==="DATA_OPERATOR"?actor.id:null;
    }

    async rows(sql,args=[]) { return (await this.client.query(sql,[this.tenant,...args])).rows; }
    async one(sql,args) { return (await this.rows(sql,args))[0]; }

    async lockBranch(id) {
        const tenant=await this.one("SELECT status,deleted_at FROM tenants WHERE id=$1 FOR UPDATE");
        check(tenant && !tenant.deleted_at && ["active","trial"].includes(tenant.status),403,"Tenant unavailable");
        const branch=await this.one(`SELECT * FROM branches WHERE tenant_id=$1 AND
            id=coalesce($2::uuid,(SELECT branch_id FROM vendor_payments WHERE tenant_id=$1 AND id=$3)) FOR SHARE`,[this.branch,id]);
        check(branch,404,"Branch unavailable");
        check(branch.status==="active" && !branch.deleted_at,409,"Branch read-only");
        this.branch=branch.id;
    }

    async authorize(permission) {
        const a=this.actor;
        check(await this.one(`SELECT 1 ${authenticationContext}
            AND u.tenant_id=$1 AND u.id=$2 AND r.name=$3 AND NOT u.must_change_password
            AND e.branch_id IS NOT DISTINCT FROM $4::uuid AND e.id IS NOT DISTINCT FROM $5::uuid
            AND EXISTS(SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                WHERE rp.role_id=r.id AND p.code=$6) FOR SHARE OF u`,
            [a.id,a.role,a.branchId,a.employeeId,permission]),403,"Financial access denied");
    }

    async recipients(audience,payment) {
        const users=audience==="managers" ? await this.rows(`SELECT u.id ${authenticationContext}
            AND u.tenant_id=$1 AND r.name='MANAGER' AND e.branch_id=$2 AND NOT u.must_change_password
            AND EXISTS(SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                WHERE rp.role_id=r.id AND p.code='vendor_payment:approve')`,[payment.branchId])
            : await this.rows(`SELECT id FROM users WHERE tenant_id=$1 AND status='active' AND deleted_at IS NULL
                AND CASE WHEN $2::uuid IS NULL THEN account_type='tenant_owner' ELSE id=$2 END`,
                [audience==="operator"?payment.createdBy:null]);
        return users.map(u=>u.id);
    }

    async returnBalance(doc) {
        const balance=await this.one(`SELECT obligation,outstanding FROM vendor_purchase_balances
            WHERE tenant_id=$1 AND branch_id=$2 AND vendor_id=$3 AND id=$4`,[this.branch,doc.vendorId,doc.purchaseId]);
        check(balance?.obligation,409,"Missing purchase obligation");
        return balance;
    }

    async returnAllocations(doc) {
        const args=[this.branch,doc.vendorId,doc.purchaseId];
        await this.rows(`SELECT p.id FROM vendor_payments p JOIN effective_vendor_allocations a
            ON a.tenant_id=p.tenant_id AND a.vendor_payment_id=p.id
            WHERE a.tenant_id=$1 AND a.branch_id=$2 AND a.vendor_id=$3 AND a.purchase_id=$4
            ORDER BY p.id FOR UPDATE OF p`,args);
        return this.rows(`SELECT * FROM effective_vendor_allocations
            WHERE tenant_id=$1 AND branch_id=$2 AND vendor_id=$3 AND purchase_id=$4
            ORDER BY created_at DESC,id DESC FOR UPDATE`,args);
    }

    async advanceVersion(doc,id) {
        const p=await this.one(`UPDATE vendor_payments SET version=version+1,updated_at=now(),updated_by=$5
            WHERE tenant_id=$1 AND branch_id=$2 AND vendor_id=$3 AND id=$4 AND status='approved' RETURNING version`,
            [this.branch,doc.vendorId,id,this.actor.id]);
        check(p,409,"Payment unavailable");
        return p.version;
    }

    async releaseAllocation(doc,row,version,replacement) {
        const insert=(amount,reversal)=>this.one(`INSERT INTO vendor_payment_allocations(tenant_id,branch_id,vendor_id,
            vendor_payment_id,purchase_id,payment_version,amount,reversal_of,purchase_return_id,created_by)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
            [this.branch,doc.vendorId,row.vendor_payment_id,doc.purchaseId,version,amount,reversal,doc.id,this.actor.id]);
        const reversal=await insert(row.amount,row.id);
        const retained=replacement==="0.00"?null:await insert(replacement,null);
        return {reversalId:reversal.id,replacementId:retained?.id??null};
    }

    async lockPurchases(payment,previous) {
        const ids=[...payment.allocations,...previous].map(item=>item.purchaseId);
        const rows=await this.rows(`SELECT p.id,b.outstanding FROM purchases p
            JOIN vendor_purchase_balances b USING(tenant_id,id)
            WHERE p.tenant_id=$1 AND p.vendor_id=$2 AND p.branch_id=$3 AND p.id=ANY($4::uuid[])
            ORDER BY p.id FOR UPDATE OF p`,[payment.vendorId,this.branch,ids]);
        check(rows.length===new Set(ids).size,409,"Invalid purchase scope");
        return new Map(rows.map(r=>[r.id,r.outstanding]));
    }

    async find(id,lock=false) {
        const p=await this.one(`SELECT ${projection},b.available AS "availableAdvance"
            FROM vendor_payments p LEFT JOIN vendor_payment_balances b USING(tenant_id,id)
            WHERE p.tenant_id=$1 AND p.id=$2 AND ($3::uuid IS NULL OR p.branch_id=$3)
            AND ($4::uuid IS NULL OR p.created_by=$4) ${lock?"FOR UPDATE OF p":"FOR SHARE OF p"}`,[id,this.branch,this.creator]);
        check(p,404,"Payment unavailable");
        p.paymentDate=p.paymentDate.toISOString();
        const posted=p.status==="approved";
        p.allocations=await this.rows(`SELECT purchase_id AS "purchaseId",sum(amount)::numeric(14,2) AS amount
            FROM ${posted?"effective_vendor_allocations":"vendor_payment_allocation_requests"}
            WHERE tenant_id=$1 AND vendor_payment_id=$2 AND payment_version<=$3
            ${posted?"":"AND payment_version=$3"} GROUP BY purchase_id ORDER BY purchase_id`,[id,p.version]);
        return p;
    }

    async replay(key,hash) {
        const row=await this.one("SELECT id,request_hash FROM vendor_payments WHERE tenant_id=$1 AND created_by=$2 AND idempotency_key=$3",
            [this.actor.id,key]);
        if (!row) return;
        check(row.request_hash===hash,409,"Idempotency key reused");
        return this.find(row.id);
    }

    async create(p,key,hash) {
        const {id}=await this.one(`WITH counter AS (
            INSERT INTO vendor_payment_counters VALUES($1,1)
            ON CONFLICT(tenant_id) DO UPDATE SET last_number=vendor_payment_counters.last_number+1
            RETURNING last_number::text n)
            INSERT INTO vendor_payments(tenant_id,vendor_id,branch_id,received_by,amount,payment_date,payment_method,
                reference,notes,created_by,idempotency_key,request_hash,reference_number,status,submitted_at)
            SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'PAY-'||lpad(n,greatest(6,length(n)),'0'),'pending_approval',now()
            FROM counter RETURNING id`,[p.vendorId,this.branch,this.actor.employeeId,p.amount,p.paymentDate,
                p.paymentMethod,p.reference,p.notes,this.actor.id,key,hash]);
        await this.allocate({id,version:1},p.allocations,true);
        return this.find(id);
    }

    async save(p,status,automatic=false) {
        const {version}=await this.one(`UPDATE vendor_payments SET amount=$3,payment_date=$4,payment_method=$5,
            reference=$6,notes=$7,status=$8,updated_by=$9,updated_at=now(),version=version+$10,
            approved_by=CASE WHEN $8='approved' THEN coalesce(approved_by,$9) END,
            approved_at=CASE WHEN $8='approved' THEN coalesce(approved_at,now()) END,
            rejected_by=CASE WHEN $8='rejected' THEN coalesce(rejected_by,$9) END,
            rejected_at=CASE WHEN $8='rejected' THEN coalesce(rejected_at,now()) END,
            rejection_reason=CASE WHEN $8='rejected' THEN $11 END,
            submitted_at=CASE WHEN status='rejected' AND $8='pending_approval' THEN now() ELSE submitted_at END
            WHERE tenant_id=$1 AND id=$2 AND branch_id=$12 RETURNING version`,
            [p.id,p.amount,p.paymentDate,p.paymentMethod,p.reference,p.notes,status,this.actor.id,
                automatic?0:1,p.rejectionReason,this.branch]);
        if (status!=="approved") await this.allocate({...p,version},p.allocations,true);
        return {...p,status,version};
    }

    async allocate(p,items,requested=false) {
        if (!items.length) return;
        await this.rows(`INSERT INTO ${requested?"vendor_payment_allocation_requests":"vendor_payment_allocations"}
            (tenant_id,vendor_id,branch_id,vendor_payment_id,purchase_id,amount,payment_version,created_by)
            SELECT tenant_id,vendor_id,branch_id,id,i."purchaseId",i.amount,$3,$4 FROM vendor_payments
            CROSS JOIN jsonb_to_recordset($5::jsonb) AS i("purchaseId" uuid, amount numeric)
            WHERE tenant_id=$1 AND id=$2`,[p.id,p.version,this.actor.id,JSON.stringify(items)]);
    }

    async reverseAllocations(p) {
        await this.rows(`INSERT INTO vendor_payment_allocations
            (tenant_id,vendor_id,branch_id,vendor_payment_id,purchase_id,amount,payment_version,created_by,reversal_of)
            SELECT tenant_id,vendor_id,branch_id,vendor_payment_id,purchase_id,amount,$3,$4,id
            FROM effective_vendor_allocations WHERE tenant_id=$1 AND vendor_payment_id=$2`,[p.id,p.version,this.actor.id]);
    }

    async correction(old,next,reason) {
        await this.rows(`INSERT INTO vendor_payment_corrections
            (tenant_id,vendor_id,branch_id,vendor_payment_id,corrected_by,reason,previous_values,new_values,previous_version,new_version)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[next.vendorId,next.branchId,next.id,this.actor.id,reason,old,next,old.version,next.version]);
    }

    async list({branchId,status,vendorId},id,history,pagination) {
        if (id) {
            const table=history==="corrections"?"vendor_payment_corrections":"vendor_payment_allocations";
            const columns=history==="corrections"
                ? 'corrected_by AS "correctedBy",reason,previous_values AS "previousValues",new_values AS "newValues",previous_version AS "previousVersion",new_version AS "newVersion"'
                : 'purchase_id AS "purchaseId",amount,payment_version AS "paymentVersion",purchase_return_id AS "purchaseReturnId",reversal_of AS "reversalOf",created_by AS "createdBy"';
            return readPage(this,pagination,`SELECT id,created_at AS "createdAt",${columns} FROM ${table}
                WHERE tenant_id=$1 AND vendor_payment_id=$2 AND ($3::uuid IS NULL OR branch_id=$3)
                ORDER BY created_at DESC,id`,[id,this.branch]);
        }
        return readPage(this,pagination,`SELECT ${projection} FROM vendor_payments p WHERE p.tenant_id=$1
            AND ($2::uuid IS NULL OR branch_id=$2) AND ($3::uuid IS NULL OR created_by=$3)
            AND ($4::text IS NULL OR status=$4) AND ($5::uuid IS NULL OR vendor_id=$5)
            ORDER BY created_at DESC,id`,[this.branch??branchId,this.creator,status,vendorId]);
    }
}
