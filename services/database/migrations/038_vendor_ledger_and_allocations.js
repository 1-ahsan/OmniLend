const scope = `
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, vendor_id uuid NOT NULL,
 branch_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), created_by uuid,
 FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id)`;
const links = `
 FOREIGN KEY(tenant_id,vendor_id,branch_id,purchase_id) REFERENCES purchases(tenant_id,vendor_id,branch_id,id),
 FOREIGN KEY(tenant_id,vendor_id,branch_id,vendor_payment_id) REFERENCES vendor_payments(tenant_id,vendor_id,branch_id,id)`;
const allocation = `${scope}, purchase_id uuid NOT NULL, vendor_payment_id uuid NOT NULL,
 amount numeric(14,2) NOT NULL CHECK(amount>0),payment_version int NOT NULL CHECK(payment_version>0),${links}`;

export const up = pgm => pgm.sql(`
CREATE TABLE vendor_ledger_entries (
 ${scope}, purchase_id uuid,vendor_payment_id uuid,source_version int NOT NULL CHECK(source_version>0),
 entry_type text NOT NULL, debit numeric(14,2) NOT NULL DEFAULT 0,credit numeric(14,2) NOT NULL DEFAULT 0,
 transaction_date timestamptz NOT NULL, description text NOT NULL,
 reversal_of uuid UNIQUE REFERENCES vendor_ledger_entries(id),
 CHECK((debit>0 AND credit=0) OR (credit>0 AND debit=0)),
 CHECK(num_nonnulls(purchase_id,vendor_payment_id)=1),
 CHECK((entry_type='purchase_received' AND purchase_id IS NOT NULL AND credit>0)
    OR (entry_type='purchase_adjustment' AND purchase_id IS NOT NULL)
    OR (entry_type IN ('payment_approved','payment_replacement') AND vendor_payment_id IS NOT NULL AND debit>0)
    OR (entry_type='payment_reversal' AND vendor_payment_id IS NOT NULL AND credit>0)),
 CHECK((entry_type='payment_reversal')=(reversal_of IS NOT NULL)),
 UNIQUE(tenant_id,purchase_id,source_version,entry_type),
 UNIQUE(tenant_id,vendor_payment_id,source_version,entry_type),${links}
);
CREATE UNIQUE INDEX single_receipt ON vendor_ledger_entries(tenant_id,purchase_id) WHERE entry_type='purchase_received';
CREATE UNIQUE INDEX single_payment ON vendor_ledger_entries(tenant_id,vendor_payment_id) WHERE entry_type='payment_approved';
CREATE INDEX vendor_statement ON vendor_ledger_entries(tenant_id,vendor_id,branch_id,transaction_date,id);
CREATE TABLE vendor_payment_allocation_requests (
 ${allocation}, UNIQUE(tenant_id,vendor_payment_id,payment_version,purchase_id)
);
CREATE TABLE vendor_payment_allocations (
 ${allocation}, reversal_of uuid UNIQUE REFERENCES vendor_payment_allocations(id)
);
CREATE UNIQUE INDEX single_allocation ON vendor_payment_allocations(tenant_id,vendor_payment_id,payment_version,purchase_id)
 WHERE reversal_of IS NULL;
CREATE INDEX purchase_allocations ON vendor_payment_allocations(tenant_id,purchase_id);
CREATE FUNCTION protect_vendor_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Immutable financial history' USING ERRCODE='23514';
END $$;
${["vendor_payment_allocations","vendor_payment_allocation_requests","vendor_ledger_entries","vendor_payment_corrections"].map(table=>
 `CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON ${table} FOR EACH STATEMENT EXECUTE FUNCTION protect_vendor_history();`).join("\n")}
CREATE VIEW effective_vendor_allocations AS
 SELECT a.* FROM vendor_payment_allocations a WHERE a.reversal_of IS NULL
 AND NOT EXISTS(SELECT FROM vendor_payment_allocations r WHERE r.reversal_of=a.id);
CREATE VIEW vendor_purchase_balances AS
 SELECT p.tenant_id,p.vendor_id,p.branch_id,p.id,p.reference_number,p.purchase_date,
 l.obligation, l.obligation-coalesce(a.used,0) outstanding
 FROM purchases p
 LEFT JOIN LATERAL (SELECT sum(credit-debit) obligation FROM vendor_ledger_entries
  WHERE tenant_id=p.tenant_id AND purchase_id=p.id) l ON true
 LEFT JOIN LATERAL (SELECT sum(amount) used FROM effective_vendor_allocations
  WHERE tenant_id=p.tenant_id AND purchase_id=p.id) a ON true WHERE p.status='received';
CREATE VIEW vendor_payment_balances AS
 SELECT p.tenant_id,p.vendor_id,p.branch_id,p.id,p.reference_number,p.payment_date,
 l.paid, l.paid-coalesce(a.used,0) available
 FROM vendor_payments p
 LEFT JOIN LATERAL (SELECT sum(debit-credit) paid FROM vendor_ledger_entries
  WHERE tenant_id=p.tenant_id AND vendor_payment_id=p.id) l ON true
 LEFT JOIN LATERAL (SELECT sum(amount) used FROM effective_vendor_allocations
  WHERE tenant_id=p.tenant_id AND vendor_payment_id=p.id) a ON true WHERE p.status='approved';
CREATE FUNCTION check_payment_balance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT FROM vendor_payment_balances b JOIN vendor_payments p USING(tenant_id,id)
    WHERE b.tenant_id=NEW.tenant_id AND b.id=NEW.id AND (available<0 OR paid IS DISTINCT FROM p.amount))
 THEN RAISE EXCEPTION 'Payment posting required' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_posted AFTER INSERT OR UPDATE ON vendor_payments
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_payment_balance();
CREATE FUNCTION check_vendor_posting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 -- Serialize aggregate checks even when a writer bypasses the repository.
 PERFORM id FROM tenants WHERE id=NEW.tenant_id FOR UPDATE;
 IF NEW.vendor_payment_id IS NOT NULL AND NOT EXISTS(SELECT FROM vendor_payments WHERE
    tenant_id=NEW.tenant_id AND id=NEW.vendor_payment_id AND status='approved') THEN
    RAISE EXCEPTION 'Unapproved payment' USING ERRCODE='23514';
 END IF;
 IF NEW.purchase_id IS NOT NULL AND NOT EXISTS(SELECT FROM purchases WHERE
    tenant_id=NEW.tenant_id AND id=NEW.purchase_id AND status='received') THEN
    RAISE EXCEPTION 'Unreceived purchase' USING ERRCODE='23514';
 END IF;
 IF NEW.reversal_of IS NOT NULL THEN
   IF TG_TABLE_NAME='vendor_ledger_entries' THEN
     IF NOT EXISTS(SELECT FROM vendor_ledger_entries WHERE id=NEW.reversal_of
       AND vendor_payment_id=NEW.vendor_payment_id AND debit=NEW.credit AND reversal_of IS NULL)
       THEN RAISE EXCEPTION 'Invalid reversal' USING ERRCODE='23514'; END IF;
   ELSE
     IF NOT EXISTS(SELECT FROM vendor_payment_allocations WHERE id=NEW.reversal_of
       AND vendor_payment_id=NEW.vendor_payment_id AND purchase_id=NEW.purchase_id AND amount=NEW.amount AND reversal_of IS NULL)
       THEN RAISE EXCEPTION 'Invalid allocation reversal' USING ERRCODE='23514'; END IF;
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION validate_vendor_totals() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT FROM vendor_payment_balances b JOIN vendor_payments p USING(tenant_id,id)
    WHERE b.tenant_id=NEW.tenant_id AND b.id=NEW.vendor_payment_id AND (available<0 OR paid IS DISTINCT FROM p.amount))
 OR EXISTS(SELECT FROM vendor_purchase_balances b JOIN purchases p USING(tenant_id,id)
    WHERE b.tenant_id=NEW.tenant_id AND b.id=NEW.purchase_id AND (outstanding<0 OR obligation IS DISTINCT FROM p.total_amount))
 THEN RAISE EXCEPTION 'Unbalanced posting' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
${["vendor_ledger_entries","vendor_payment_allocations"].map(table=>`
 CREATE TRIGGER valid_post BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION check_vendor_posting();
 CREATE CONSTRAINT TRIGGER balanced AFTER INSERT ON ${table} DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION validate_vendor_totals();`).join("\n")}
`);

export const down = pgm => pgm.sql(`
DO $$ BEGIN IF EXISTS(SELECT FROM vendor_ledger_entries) OR EXISTS(SELECT FROM vendor_payment_allocation_requests)
 THEN RAISE EXCEPTION 'Preserve financial history'; END IF; END $$;
DROP TRIGGER payment_posted ON vendor_payments;
DROP FUNCTION check_payment_balance();
DROP VIEW vendor_payment_balances,vendor_purchase_balances,effective_vendor_allocations;
DROP TABLE vendor_payment_allocations,vendor_payment_allocation_requests,vendor_ledger_entries;
DROP TRIGGER immutable ON vendor_payment_corrections;
DROP FUNCTION protect_vendor_history(),check_vendor_posting(),validate_vendor_totals();
`);
