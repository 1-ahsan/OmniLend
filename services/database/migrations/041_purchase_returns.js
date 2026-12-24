const codes = ["view","create","update","approve","reject","history"].map(c=>"'purchase_return:"+c+"'").join(",");
const ledgerCheck = `(entry_type='purchase_received' AND purchase_id IS NOT NULL AND credit>0)
 OR (entry_type='purchase_adjustment' AND purchase_id IS NOT NULL)
 OR (entry_type IN ('payment_approved','payment_replacement') AND vendor_payment_id IS NOT NULL AND debit>0)
 OR (entry_type='payment_reversal' AND vendor_payment_id IS NOT NULL AND credit>0)`;

function totals(returns) {
    return `CREATE OR REPLACE FUNCTION validate_vendor_totals() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT FROM vendor_payment_balances b JOIN vendor_payments p USING(tenant_id,id)
    WHERE b.tenant_id=NEW.tenant_id AND b.id=NEW.vendor_payment_id AND (available<0 OR paid IS DISTINCT FROM p.amount))
 OR EXISTS(SELECT FROM vendor_purchase_balances b JOIN purchases p USING(tenant_id,id)
    WHERE b.tenant_id=NEW.tenant_id AND b.id=NEW.purchase_id AND (outstanding<0 OR obligation IS DISTINCT FROM
    p.total_amount${returns?"-approved_return_value(p.tenant_id,p.id)":""}))
 THEN RAISE EXCEPTION 'Unbalanced posting' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;`;
}

export const up = pgm => pgm.sql(`
CREATE TABLE purchase_return_counters(tenant_id uuid PRIMARY KEY REFERENCES tenants(id), last_number bigint NOT NULL);
CREATE TABLE purchase_returns(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, branch_id uuid NOT NULL,
 purchase_id uuid NOT NULL, vendor_id uuid NOT NULL, reference_number text NOT NULL,
 status text NOT NULL DEFAULT 'pending_approval' CHECK(status IN ('pending_approval','approved','rejected')),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
 total_quantity int NOT NULL CHECK(total_quantity>0), total_amount numeric(14,2) NOT NULL CHECK(total_amount>0),
 version int NOT NULL DEFAULT 1 CHECK(version>0), selection_version int NOT NULL DEFAULT 1,
 created_by uuid NOT NULL, submitted_at timestamptz NOT NULL DEFAULT now(),
 approved_by uuid, approved_at timestamptz, approval_mode text CHECK(approval_mode IN ('manual','automatic')),
 rejected_by uuid, rejected_at timestamptz, rejection_reason text CHECK(length(trim(rejection_reason)) BETWEEN 1 AND 500),
 idempotency_key varchar(100) NOT NULL, request_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,id,purchase_id), UNIQUE(tenant_id,reference_number),
 UNIQUE(tenant_id,created_by,idempotency_key),
 FOREIGN KEY(tenant_id,vendor_id,branch_id,purchase_id) REFERENCES purchases(tenant_id,vendor_id,branch_id,id),
 FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id),
 FOREIGN KEY(tenant_id,approved_by) REFERENCES users(tenant_id,id),
 FOREIGN KEY(tenant_id,rejected_by) REFERENCES users(tenant_id,id),
 CHECK(num_nonnulls(approved_at,approved_by,approval_mode)=CASE WHEN status='approved' THEN 3 ELSE 0 END),
 CHECK(num_nonnulls(rejected_at,rejected_by,rejection_reason)=CASE WHEN status='rejected' THEN 3 ELSE 0 END)
);
CREATE INDEX return_queue ON purchase_returns(tenant_id,branch_id,status,created_at);
CREATE INDEX return_purchase ON purchase_returns(tenant_id,purchase_id,status);
CREATE INDEX return_vendor ON purchase_returns(tenant_id,vendor_id,created_at);
CREATE INDEX return_creator ON purchase_returns(tenant_id,created_by,status);
CREATE FUNCTION approved_return_value(uuid,uuid) RETURNS numeric LANGUAGE sql STABLE AS $$
 SELECT coalesce(sum(total_amount),0.00) FROM purchase_returns WHERE tenant_id=$1 AND purchase_id=$2 AND status='approved'
$$;
CREATE TABLE purchase_return_units(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, purchase_return_id uuid NOT NULL,
 return_version int NOT NULL, purchase_id uuid NOT NULL, inventory_unit_id uuid NOT NULL,
 purchase_item_id uuid NOT NULL, product_id uuid NOT NULL, unit_cost numeric(14,2) NOT NULL CHECK(unit_cost>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,purchase_return_id,return_version,inventory_unit_id),
 FOREIGN KEY(tenant_id,purchase_return_id,purchase_id) REFERENCES purchase_returns(tenant_id,id,purchase_id),
 FOREIGN KEY(tenant_id,inventory_unit_id) REFERENCES inventory_units(tenant_id,id)
);
CREATE INDEX return_unit_lookup ON purchase_return_units(tenant_id,inventory_unit_id);
CREATE TABLE purchase_return_unit_claims(
 tenant_id uuid NOT NULL, inventory_unit_id uuid NOT NULL, purchase_return_id uuid NOT NULL,
 return_version int NOT NULL, claimed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,inventory_unit_id),
 FOREIGN KEY(tenant_id,purchase_return_id,return_version,inventory_unit_id)
 REFERENCES purchase_return_units(tenant_id,purchase_return_id,return_version,inventory_unit_id)
);
CREATE INDEX return_claims ON purchase_return_unit_claims(tenant_id,purchase_return_id);
CREATE TABLE purchase_return_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,purchase_return_id uuid NOT NULL,
 version int NOT NULL,event_type text NOT NULL,previous_values jsonb,new_values jsonb NOT NULL,
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,purchase_return_id,version,event_type),
 FOREIGN KEY(tenant_id,purchase_return_id) REFERENCES purchase_returns(tenant_id,id),
 FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id)
);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON purchase_return_events EXECUTE FUNCTION protect_vendor_history();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON purchase_return_units EXECUTE FUNCTION protect_vendor_history();
CREATE TRIGGER immutable BEFORE DELETE OR TRUNCATE ON purchase_returns EXECUTE FUNCTION protect_vendor_history();
CREATE TRIGGER final_return BEFORE UPDATE ON purchase_returns FOR EACH ROW WHEN(OLD.status='approved') EXECUTE FUNCTION protect_vendor_history();
CREATE TRIGGER immutable BEFORE UPDATE OR TRUNCATE ON purchase_return_unit_claims EXECUTE FUNCTION protect_vendor_history();

-- A document revision can only snapshot units from its own received purchase.
CREATE FUNCTION validate_return_selection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM purchase_returns r
    JOIN purchases p ON p.tenant_id=r.tenant_id AND p.id=r.purchase_id AND p.status='received' AND p.received_at IS NOT NULL
    JOIN inventory_units u ON u.tenant_id=p.tenant_id AND u.purchase_id=p.id AND u.id=NEW.inventory_unit_id
    JOIN purchase_items i ON i.tenant_id=u.tenant_id AND i.id=u.purchase_item_id
    WHERE r.tenant_id=NEW.tenant_id AND r.id=NEW.purchase_return_id AND r.status<>'approved'
    AND r.version=NEW.return_version AND r.selection_version=NEW.return_version
    AND u.status='AVAILABLE' AND u.branch_id=r.branch_id AND u.origin_branch_id=r.branch_id
    AND i.id=NEW.purchase_item_id AND i.product_id=NEW.product_id AND i.unit_cost=NEW.unit_cost
    FOR UPDATE OF r,u)
 THEN RAISE EXCEPTION 'Invalid return selection' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_selection BEFORE INSERT ON purchase_return_units FOR EACH ROW EXECUTE FUNCTION validate_return_selection();

CREATE FUNCTION protect_return_cost() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT FROM purchase_returns WHERE tenant_id=OLD.tenant_id AND purchase_id=OLD.purchase_id
    AND status IN ('pending_approval','approved'))
 THEN RAISE EXCEPTION 'Protected return cost' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_return_cost BEFORE UPDATE OF unit_cost ON purchase_items FOR EACH ROW
 WHEN(OLD.unit_cost IS DISTINCT FROM NEW.unit_cost) EXECUTE FUNCTION protect_return_cost();

-- branch_inventory tracks sellable quantity. A permanent claim consumes the pending reservation.
CREATE FUNCTION return_stock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE u inventory_units; r purchase_returns;
BEGIN
 IF TG_OP='INSERT' THEN
   SELECT * INTO r FROM purchase_returns WHERE tenant_id=NEW.tenant_id AND id=NEW.purchase_return_id FOR UPDATE;
   SELECT * INTO u FROM inventory_units WHERE tenant_id=NEW.tenant_id AND id=NEW.inventory_unit_id FOR UPDATE;
   IF r.status IS DISTINCT FROM 'pending_approval' OR r.selection_version<>NEW.return_version
      OR u.status IS DISTINCT FROM 'AVAILABLE' OR u.branch_id<>r.branch_id OR u.origin_branch_id<>r.branch_id
      OR u.purchase_id<>r.purchase_id THEN RAISE EXCEPTION 'Invalid claim' USING ERRCODE='23514'; END IF;
 ELSE
   IF NOT EXISTS(SELECT FROM purchase_returns WHERE tenant_id=OLD.tenant_id AND id=OLD.purchase_return_id AND status='rejected')
     THEN RAISE EXCEPTION 'Protected claim' USING ERRCODE='23514'; END IF;
   SELECT * INTO u FROM inventory_units WHERE tenant_id=OLD.tenant_id AND id=OLD.inventory_unit_id FOR UPDATE;
 END IF;
 UPDATE branch_inventory SET quantity=quantity+CASE WHEN TG_OP='INSERT' THEN -1 ELSE 1 END,updated_at=clock_timestamp()
 WHERE tenant_id=u.tenant_id AND branch_id=u.branch_id AND product_id=u.product_id AND (TG_OP='DELETE' OR quantity>0);
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing stock' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER claim_stock AFTER INSERT OR DELETE ON purchase_return_unit_claims FOR EACH ROW EXECUTE FUNCTION return_stock();

ALTER TABLE inventory_movements DROP CONSTRAINT inventory_movements_movement_type_check,
 DROP CONSTRAINT inventory_movements_from_branch_id_check, DROP CONSTRAINT inventory_movements_previous_status_check,
 DROP CONSTRAINT inventory_movements_new_status_check, DROP CONSTRAINT inventory_movements_reference_type_check,
 DROP CONSTRAINT inventory_movements_tenant_id_inventory_unit_id_key, ALTER to_branch_id DROP NOT NULL,
 ADD CONSTRAINT movement_once UNIQUE(tenant_id,inventory_unit_id,movement_type),
 ADD CONSTRAINT movement_shape CHECK(
 (movement_type='RECEIVED' AND from_branch_id IS NULL AND to_branch_id IS NOT NULL AND previous_status IS NULL
  AND new_status='AVAILABLE' AND reference_type='PURCHASE') OR
 (movement_type='RETURNED_TO_VENDOR' AND from_branch_id IS NOT NULL AND to_branch_id IS NULL
  AND previous_status IS NOT DISTINCT FROM 'AVAILABLE' AND new_status='RETURNED_TO_VENDOR' AND reference_type='PURCHASE_RETURN'));
DROP TRIGGER protect_units ON inventory_units;
CREATE TRIGGER protect_units BEFORE DELETE OR TRUNCATE ON inventory_units EXECUTE FUNCTION inventory_protect();
CREATE FUNCTION return_inventory() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r purchase_returns;
BEGIN
 SELECT p.* INTO r FROM purchase_return_unit_claims c JOIN purchase_returns p
 ON p.tenant_id=c.tenant_id AND p.id=c.purchase_return_id
 WHERE c.tenant_id=OLD.tenant_id AND c.inventory_unit_id=OLD.id AND p.status='approved';
 IF NOT FOUND OR OLD.status<>'AVAILABLE' OR NEW.status<>'RETURNED_TO_VENDOR'
    OR (to_jsonb(NEW)-'status'-'updated_at') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'updated_at')
 THEN RAISE EXCEPTION 'Immutable inventory record' USING ERRCODE='23514'; END IF;
 INSERT INTO inventory_movements(tenant_id,inventory_unit_id,movement_type,from_branch_id,previous_status,
 new_status,reference_type,reference_id,performed_by)
 VALUES(OLD.tenant_id,OLD.id,NEW.status,OLD.branch_id,OLD.status,NEW.status,'PURCHASE_RETURN',r.id,r.approved_by);
 RETURN NEW;
END $$;
CREATE TRIGGER return_inventory BEFORE UPDATE ON inventory_units FOR EACH ROW EXECUTE FUNCTION return_inventory();
CREATE TRIGGER protect_outbound BEFORE INSERT ON inventory_movements FOR EACH ROW
 WHEN(NEW.movement_type='RETURNED_TO_VENDOR' AND pg_trigger_depth()=0) EXECUTE FUNCTION inventory_protect();

ALTER TABLE vendor_ledger_entries DROP CONSTRAINT vendor_ledger_entries_check2,
 ADD purchase_return_id uuid UNIQUE,
 ADD FOREIGN KEY(tenant_id,purchase_return_id,purchase_id) REFERENCES purchase_returns(tenant_id,id,purchase_id),
 ADD CONSTRAINT return_link CHECK((entry_type='purchase_return')=(purchase_return_id IS NOT NULL)),
 ADD CONSTRAINT ledger_shape CHECK(${ledgerCheck} OR (entry_type='purchase_return' AND debit>0 AND purchase_id IS NOT NULL));
ALTER TABLE vendor_payment_allocations ADD purchase_return_id uuid,
 ADD FOREIGN KEY(tenant_id,purchase_return_id,purchase_id) REFERENCES purchase_returns(tenant_id,id,purchase_id);
${totals(true)}
CREATE FUNCTION check_return() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r purchase_returns; n int; cost numeric;
BEGIN
 SELECT * INTO r FROM purchase_returns WHERE tenant_id=NEW.tenant_id AND id=NEW.id;
 SELECT count(*),sum(i.unit_cost) INTO n,cost FROM purchase_return_units s
 JOIN inventory_units u ON u.tenant_id=s.tenant_id AND u.id=s.inventory_unit_id AND u.purchase_id=s.purchase_id
 AND u.purchase_item_id=s.purchase_item_id AND u.product_id=s.product_id
 JOIN purchase_items i ON i.tenant_id=u.tenant_id AND i.id=u.purchase_item_id AND i.unit_cost=s.unit_cost
 LEFT JOIN purchase_return_unit_claims c ON c.tenant_id=u.tenant_id AND c.inventory_unit_id=u.id AND c.purchase_return_id=r.id
 WHERE s.tenant_id=r.tenant_id AND s.purchase_return_id=r.id AND s.return_version=r.selection_version
 AND (r.status='rejected' AND c.inventory_unit_id IS NULL OR
 (c.return_version=r.selection_version AND u.status=CASE WHEN r.status='approved' THEN 'RETURNED_TO_VENDOR' ELSE 'AVAILABLE' END));
 IF n<>r.total_quantity OR cost IS DISTINCT FROM r.total_amount OR
 (r.status='approved' AND NOT EXISTS(SELECT FROM vendor_ledger_entries WHERE tenant_id=r.tenant_id
 AND purchase_return_id=r.id AND debit=r.total_amount))
 THEN RAISE EXCEPTION 'Incomplete purchase return' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER complete_return AFTER INSERT OR UPDATE ON purchase_returns
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_return();
INSERT INTO permissions(code,description) SELECT code,replace(code,':',' ') FROM unnest(ARRAY[${codes}]) code;
INSERT INTO role_permissions(role_id,permission_id)
 SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE p.code IN (${codes}) AND
 (r.name='MANAGER' AND p.code<>'purchase_return:update' OR r.name='OWNER' AND p.code IN ('purchase_return:view','purchase_return:history')
 OR r.name='DATA_OPERATOR' AND p.code NOT IN ('purchase_return:approve','purchase_return:reject'));
`);

export const down = pgm => pgm.sql(`
DO $$ BEGIN
 IF EXISTS(SELECT FROM purchase_returns) THEN RAISE EXCEPTION 'Cannot discard return history'; END IF;
END $$;
DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
DELETE FROM permissions WHERE code IN (${codes});
${totals(false)}
ALTER TABLE vendor_payment_allocations DROP purchase_return_id;
ALTER TABLE vendor_ledger_entries DROP CONSTRAINT ledger_shape,DROP purchase_return_id,
 ADD CONSTRAINT vendor_ledger_entries_check2 CHECK(${ledgerCheck});
DROP TRIGGER protect_return_cost ON purchase_items;
DROP TRIGGER return_inventory ON inventory_units;
DROP TRIGGER protect_units ON inventory_units;
CREATE TRIGGER protect_units BEFORE UPDATE OR DELETE OR TRUNCATE ON inventory_units EXECUTE FUNCTION inventory_protect();
DROP TRIGGER protect_outbound ON inventory_movements;
ALTER TABLE inventory_movements DROP CONSTRAINT movement_shape,DROP CONSTRAINT movement_once,
 ALTER to_branch_id SET NOT NULL, ADD UNIQUE(tenant_id,inventory_unit_id),
 ADD CHECK(movement_type='RECEIVED'),ADD CHECK(from_branch_id IS NULL),ADD CHECK(previous_status IS NULL),
 ADD CHECK(new_status='AVAILABLE'),ADD CHECK(reference_type='PURCHASE');
DROP TABLE purchase_return_events,purchase_return_unit_claims,purchase_return_units,purchase_returns,purchase_return_counters;
DROP FUNCTION validate_return_selection(),protect_return_cost(),return_stock(),return_inventory(),check_return(),approved_return_value(uuid,uuid);
`);
