export const up = pgm => pgm.sql(`
CREATE TABLE vendor_payment_counters (
 tenant_id uuid PRIMARY KEY REFERENCES tenants(id), last_number bigint NOT NULL CHECK(last_number>0)
);
ALTER TABLE purchases ADD CONSTRAINT purchase_financial_scope UNIQUE(tenant_id,vendor_id,branch_id,id);
ALTER TABLE vendor_payments
 ALTER amount TYPE numeric(14,2),
 ADD reference_number text,
 ADD status text NOT NULL DEFAULT 'legacy' CHECK(status IN ('legacy','pending_approval','approved','rejected')),
 ADD created_by uuid, ADD submitted_at timestamptz,
 ADD approved_by uuid, ADD approved_at timestamptz,
 ADD rejected_by uuid, ADD rejected_at timestamptz, ADD rejection_reason text,
 ADD updated_by uuid, ADD updated_at timestamptz,
 ADD version integer NOT NULL DEFAULT 1 CHECK(version>0),
 ADD idempotency_key varchar(100), ADD request_hash text,
 ADD UNIQUE(tenant_id,vendor_id,branch_id,id),
 ADD UNIQUE(tenant_id,reference_number), ADD UNIQUE(tenant_id,created_by,idempotency_key),
 ADD FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id),
 ADD FOREIGN KEY(tenant_id,updated_by) REFERENCES users(tenant_id,id),
 ADD FOREIGN KEY(tenant_id,approved_by) REFERENCES users(tenant_id,id),
 ADD FOREIGN KEY(tenant_id,rejected_by) REFERENCES users(tenant_id,id),
 ADD CHECK(status='legacy' OR (reference_number IS NOT NULL AND created_by IS NOT NULL AND submitted_at IS NOT NULL AND
   idempotency_key IS NOT NULL AND request_hash IS NOT NULL AND purchase_id IS NULL AND
   (status!='approved' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)) AND
   (status!='rejected' OR (rejected_by IS NOT NULL AND rejected_at IS NOT NULL AND coalesce(trim(rejection_reason),'')!=''))));
CREATE FUNCTION guard_vendor_payment_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.id,OLD.tenant_id,OLD.branch_id,OLD.vendor_id,OLD.reference_number,OLD.created_at,OLD.created_by,
     OLD.received_by,OLD.idempotency_key,OLD.request_hash) IS DISTINCT FROM
    (NEW.id,NEW.tenant_id,NEW.branch_id,NEW.vendor_id,NEW.reference_number,NEW.created_at,NEW.created_by,
     NEW.received_by,NEW.idempotency_key,NEW.request_hash)
 OR (OLD.status='approved' AND (NEW.status,NEW.approved_by,NEW.approved_at) IS DISTINCT FROM
    (OLD.status,OLD.approved_by,OLD.approved_at))
 OR (NEW.version<>OLD.version+1 AND NOT (NEW.version=OLD.version AND OLD.status='pending_approval'
    AND NEW.status='approved' AND NEW.created_by=NEW.approved_by))
 THEN RAISE EXCEPTION 'Immutable payment identity or invalid revision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_payment_identity BEFORE UPDATE ON vendor_payments
 FOR EACH ROW EXECUTE FUNCTION guard_vendor_payment_identity();
CREATE INDEX vendor_payment_queue ON vendor_payments(tenant_id,branch_id,status,created_at);
-- Only bank transfer identifiers within a single vendor and originating branch are considered unique.
CREATE UNIQUE INDEX vendor_bank_reference ON vendor_payments(tenant_id,branch_id,vendor_id,lower(trim(reference)))
 WHERE payment_method='bank_transfer' AND status IN ('pending_approval','approved') AND trim(reference)<>'';
CREATE TABLE vendor_payment_corrections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL,vendor_id uuid NOT NULL,branch_id uuid NOT NULL,
 vendor_payment_id uuid NOT NULL,corrected_by uuid NOT NULL,reason text NOT NULL CHECK(trim(reason)<>''),
 previous_values jsonb NOT NULL,new_values jsonb NOT NULL,previous_version int NOT NULL,
 new_version int NOT NULL CHECK(new_version=previous_version+1),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,vendor_payment_id,new_version),
 FOREIGN KEY(tenant_id,corrected_by) REFERENCES users(tenant_id,id),
 FOREIGN KEY(tenant_id,vendor_id,branch_id,vendor_payment_id) REFERENCES vendor_payments(tenant_id,vendor_id,branch_id,id)
);
`);

export const down = pgm => pgm.sql(`
DO $$ BEGIN IF EXISTS(SELECT FROM vendor_payments WHERE status!='legacy') THEN RAISE EXCEPTION 'Preserve payment history'; END IF; END $$;
DROP TRIGGER protect_payment_identity ON vendor_payments;
DROP FUNCTION guard_vendor_payment_identity();
DROP TABLE vendor_payment_corrections,vendor_payment_counters;
DROP INDEX vendor_payment_queue,vendor_bank_reference;
ALTER TABLE vendor_payments DROP reference_number,DROP status,DROP created_by,DROP submitted_at,
 DROP approved_by,DROP approved_at,DROP rejected_by,DROP rejected_at,DROP rejection_reason,
 DROP updated_by,DROP updated_at,DROP version,DROP idempotency_key,DROP request_hash,
 DROP CONSTRAINT vendor_payments_tenant_id_vendor_id_branch_id_id_key, ALTER amount TYPE numeric(12,2);
ALTER TABLE purchases DROP CONSTRAINT purchase_financial_scope;
`);
