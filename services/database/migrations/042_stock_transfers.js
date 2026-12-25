const codes = ["view","history","create","approve","reject","cancel","dispatch","receive","resolve"]
    .map(action => "'stock_transfer:"+action+"'").join(",");
const original = `
 (movement_type='RECEIVED' AND from_branch_id IS NULL AND to_branch_id IS NOT NULL AND previous_status IS NULL
  AND new_status='AVAILABLE' AND reference_type='PURCHASE') OR
 (movement_type='RETURNED_TO_VENDOR' AND from_branch_id IS NOT NULL AND to_branch_id IS NULL
  AND previous_status IS NOT DISTINCT FROM 'AVAILABLE' AND new_status='RETURNED_TO_VENDOR' AND reference_type='PURCHASE_RETURN')`;

export const up = pgm => pgm.sql(`
CREATE TABLE stock_transfers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL,
 transfer_number text NOT NULL DEFAULT ('ST-' || gen_random_uuid()),
 source_branch_id uuid NOT NULL, destination_branch_id uuid NOT NULL,
 CHECK(source_branch_id<>destination_branch_id),
 status text NOT NULL DEFAULT 'pending_approval', version int NOT NULL DEFAULT 1,
 reason text, requested_by uuid NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(),
 approved_by uuid, approved_at timestamptz, rejected_by uuid, rejected_at timestamptz, rejection_reason text,
 cancelled_by uuid, cancelled_at timestamptz, cancellation_reason text,
 dispatched_by uuid, dispatched_at timestamptz, received_by uuid, received_at timestamptz, resolved_by uuid, resolved_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now(), CHECK(requested_by<>approved_by),
 CHECK((approved_by IS NULL)=(approved_at IS NULL)),
 CHECK(status='cancelled' OR (approved_by IS NOT NULL)=(status IN ('approved','in_transit','discrepancy','received','resolved'))),
 CHECK((dispatched_by IS NOT NULL)=(status IN ('in_transit','discrepancy','received','resolved'))),
 CHECK((rejected_by IS NOT NULL)=(status='rejected')),
 CHECK((cancelled_by IS NOT NULL)=(status='cancelled')),
 CHECK((received_by IS NOT NULL)=(status='received')),
 CHECK((resolved_by IS NOT NULL)=(status='resolved')),
 CHECK(status<>'cancelled' OR coalesce(length(trim(cancellation_reason)),0)>0),
 CHECK(status<>'rejected' OR coalesce(length(trim(rejection_reason)),0)>0),
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,transfer_number),
 FOREIGN KEY(tenant_id,source_branch_id) REFERENCES branches(tenant_id,id),
 FOREIGN KEY(tenant_id,destination_branch_id) REFERENCES branches(tenant_id,id),
 ${["requested","approved","rejected","cancelled","dispatched","received","resolved"].map(k=>
    "FOREIGN KEY(tenant_id,"+k+"_by) REFERENCES users(tenant_id,id)").join(",")}
);
CREATE INDEX transfer_source ON stock_transfers(tenant_id,source_branch_id,status,requested_at);
CREATE INDEX transfer_destination ON stock_transfers(tenant_id,destination_branch_id,status,requested_at);
CREATE TABLE stock_transfer_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, stock_transfer_id uuid NOT NULL,
 product_id uuid NOT NULL, requested_quantity int NOT NULL CHECK(requested_quantity>0),
 UNIQUE(tenant_id,stock_transfer_id,product_id), UNIQUE(tenant_id,stock_transfer_id,id),
 FOREIGN KEY(tenant_id,stock_transfer_id) REFERENCES stock_transfers(tenant_id,id),
 FOREIGN KEY(tenant_id,product_id) REFERENCES products(tenant_id,id)
);
CREATE TABLE stock_transfer_units (
 tenant_id uuid NOT NULL, stock_transfer_id uuid NOT NULL, stock_transfer_item_id uuid NOT NULL,
 inventory_unit_id uuid NOT NULL, status text NOT NULL DEFAULT 'RESERVED',
 PRIMARY KEY(tenant_id,stock_transfer_id,inventory_unit_id),
 FOREIGN KEY(tenant_id,stock_transfer_id,stock_transfer_item_id) REFERENCES stock_transfer_items(tenant_id,stock_transfer_id,id),
 FOREIGN KEY(tenant_id,inventory_unit_id) REFERENCES inventory_units(tenant_id,id)
);
CREATE UNIQUE INDEX transfer_active ON stock_transfer_units(tenant_id,inventory_unit_id)
 WHERE status IN ('RESERVED','IN_TRANSIT');
CREATE TABLE stock_transfer_events (
 tenant_id uuid NOT NULL, stock_transfer_id uuid NOT NULL, version int NOT NULL,
 actor_user_id uuid NOT NULL, previous_status text, new_status text NOT NULL, metadata jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(tenant_id,stock_transfer_id,version),
 FOREIGN KEY(tenant_id,stock_transfer_id) REFERENCES stock_transfers(tenant_id,id),
 FOREIGN KEY(tenant_id,actor_user_id) REFERENCES users(tenant_id,id)
);
CREATE TABLE stock_transfer_receipt_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, stock_transfer_id uuid NOT NULL,
 version int NOT NULL, attempted_by uuid NOT NULL, receipt jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,stock_transfer_id,version),
 FOREIGN KEY(tenant_id,stock_transfer_id) REFERENCES stock_transfers(tenant_id,id),
 FOREIGN KEY(tenant_id,attempted_by) REFERENCES users(tenant_id,id)
);
CREATE TABLE stock_transfer_idempotency (
 tenant_id uuid NOT NULL, actor_id uuid NOT NULL, operation text NOT NULL, key text NOT NULL,
 request jsonb NOT NULL, response jsonb NOT NULL, stock_transfer_id uuid NOT NULL,
 PRIMARY KEY(tenant_id,actor_id,operation,key),
 FOREIGN KEY(tenant_id,stock_transfer_id) REFERENCES stock_transfers(tenant_id,id),
 FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id)
);
${["items","events","receipt_attempts","idempotency"].map(t=>
 "CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON stock_transfer_"+t+" EXECUTE FUNCTION inventory_protect();").join("\n")}
CREATE TRIGGER immutable BEFORE DELETE OR TRUNCATE ON stock_transfers EXECUTE FUNCTION inventory_protect();
CREATE TRIGGER immutable BEFORE DELETE OR TRUNCATE ON stock_transfer_units EXECUTE FUNCTION inventory_protect();

CREATE FUNCTION transfer_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.version=1 AND NEW.status='pending_approval' THEN RETURN NEW; END IF;
 ELSIF (NEW.id,NEW.tenant_id,NEW.transfer_number,NEW.source_branch_id,NEW.destination_branch_id,NEW.requested_by,NEW.requested_at,NEW.reason)
 IS NOT DISTINCT FROM (OLD.id,OLD.tenant_id,OLD.transfer_number,OLD.source_branch_id,OLD.destination_branch_id,OLD.requested_by,OLD.requested_at,OLD.reason)
 AND (OLD.approved_by IS NULL OR (OLD.approved_by,OLD.approved_at) IS NOT DISTINCT FROM (NEW.approved_by,NEW.approved_at))
 AND (OLD.dispatched_by IS NULL OR (OLD.dispatched_by,OLD.dispatched_at) IS NOT DISTINCT FROM (NEW.dispatched_by,NEW.dispatched_at))
 AND NEW.version=OLD.version+1 AND (
    OLD.status='pending_approval' AND NEW.status IN ('approved','cancelled','rejected') OR
    OLD.status='approved' AND NEW.status IN ('cancelled','in_transit') OR
    OLD.status IN ('in_transit','discrepancy') AND NEW.status IN ('discrepancy','received') OR OLD.status='discrepancy' AND NEW.status='resolved'
 ) THEN RETURN NEW;
 END IF;
 RAISE EXCEPTION 'Invalid transfer transition' USING ERRCODE='23514';
END $$;
CREATE TRIGGER transition BEFORE INSERT OR UPDATE ON stock_transfers FOR EACH ROW EXECUTE FUNCTION transfer_transition();

ALTER TABLE inventory_movements DROP CONSTRAINT movement_once, DROP CONSTRAINT movement_shape,
 ADD CONSTRAINT movement_shape CHECK(${original} OR
 (reference_type='STOCK_TRANSFER' AND movement_type IN ('TRANSFER_RESERVED','TRANSFER_RELEASED','TRANSFER_DISPATCHED','TRANSFER_RECEIVED','TRANSFER_LOST','TRANSFER_DAMAGED')
 AND from_branch_id IS NOT NULL AND to_branch_id IS NOT NULL AND from_branch_id<>to_branch_id));
CREATE UNIQUE INDEX original_once ON inventory_movements(tenant_id,inventory_unit_id,movement_type) WHERE reference_type<>'STOCK_TRANSFER';
CREATE UNIQUE INDEX transfer_once ON inventory_movements(tenant_id,inventory_unit_id,movement_type,reference_id) WHERE reference_type='STOCK_TRANSFER';
CREATE TRIGGER protect_transfer_history BEFORE INSERT ON inventory_movements FOR EACH ROW
 WHEN(NEW.reference_type='STOCK_TRANSFER' AND pg_trigger_depth()=0) EXECUTE FUNCTION inventory_protect();
DROP TRIGGER return_inventory ON inventory_units;
CREATE TRIGGER return_inventory BEFORE UPDATE ON inventory_units FOR EACH ROW
 WHEN(pg_trigger_depth()=0 OR NEW.status='RETURNED_TO_VENDOR') EXECUTE FUNCTION return_inventory();
CREATE TRIGGER transfer_identity BEFORE UPDATE ON inventory_units FOR EACH ROW
 WHEN(OLD.id<>NEW.id OR OLD.tenant_id<>NEW.tenant_id OR OLD.origin_branch_id<>NEW.origin_branch_id
 OR OLD.purchase_id<>NEW.purchase_id OR OLD.purchase_item_id<>NEW.purchase_item_id OR OLD.product_id<>NEW.product_id
 OR OLD.line_position<>NEW.line_position OR OLD.purchased_quantity<>NEW.purchased_quantity) EXECUTE FUNCTION inventory_protect();

-- Only the purchase receipt transaction may attach IMEIs to a serialized unit.
CREATE FUNCTION freeze_inventory_imei() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT FROM inventory_movements WHERE tenant_id=NEW.tenant_id AND inventory_unit_id=NEW.inventory_unit_id
    AND movement_type='RECEIVED' AND xmin<>pg_current_xact_id()::xid)
 THEN RAISE EXCEPTION 'Immutable inventory identifiers' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER freeze_imei BEFORE INSERT ON inventory_unit_identifiers FOR EACH ROW
 WHEN(NEW.identifier_type='IMEI') EXECUTE FUNCTION freeze_inventory_imei();

-- Line membership closes when the request is recorded. Assignments close on approval.
CREATE FUNCTION transfer_membership() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d stock_transfers;
BEGIN
 SELECT * INTO STRICT d FROM stock_transfers WHERE tenant_id=NEW.tenant_id AND id=NEW.stock_transfer_id FOR UPDATE;
 IF (TG_TABLE_NAME='stock_transfer_items' AND d.status<>'pending_approval')
 OR (TG_TABLE_NAME='stock_transfer_units' AND d.status<>'approved')
 OR EXISTS(SELECT FROM stock_transfer_events WHERE tenant_id=d.tenant_id AND stock_transfer_id=d.id AND version=d.version)
 THEN RAISE EXCEPTION 'Closed transfer manifest' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER closed BEFORE INSERT ON stock_transfer_items FOR EACH ROW EXECUTE FUNCTION transfer_membership();
CREATE TRIGGER closed BEFORE INSERT ON stock_transfer_units FOR EACH ROW EXECUTE FUNCTION transfer_membership();

CREATE FUNCTION transfer_stock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d stock_transfers; u inventory_units; target text; actor uuid; movement text;
BEGIN
 SELECT * INTO STRICT d FROM stock_transfers WHERE tenant_id=NEW.tenant_id AND id=NEW.stock_transfer_id FOR UPDATE;
 SELECT i.* INTO STRICT u FROM inventory_units i JOIN stock_transfer_items l
 ON l.tenant_id=i.tenant_id AND l.product_id=i.product_id
 WHERE i.tenant_id=d.tenant_id AND i.id=NEW.inventory_unit_id AND l.id=NEW.stock_transfer_item_id
 AND l.stock_transfer_id=d.id AND i.branch_id=d.source_branch_id FOR UPDATE OF i;
 IF TG_OP='INSERT' AND NEW.status='RESERVED' AND d.status='approved' AND u.status='AVAILABLE'
 AND NOT EXISTS(SELECT FROM purchase_return_unit_claims WHERE tenant_id=u.tenant_id AND inventory_unit_id=u.id) THEN
   target:='RESERVED'; actor:=d.approved_by; movement:='TRANSFER_RESERVED';
   UPDATE branch_inventory SET quantity=quantity-1,updated_at=clock_timestamp()
   WHERE tenant_id=u.tenant_id AND branch_id=u.branch_id AND product_id=u.product_id AND quantity>0;
   IF NOT FOUND THEN RAISE EXCEPTION 'Missing stock' USING ERRCODE='23514'; END IF;
 ELSIF TG_OP='UPDATE' AND (to_jsonb(OLD)-'status')=(to_jsonb(NEW)-'status') AND OLD.status=u.status THEN
   IF u.status='RESERVED' AND NEW.status='RELEASED' AND d.status='cancelled' THEN
     target:='AVAILABLE'; actor:=d.cancelled_by; movement:='TRANSFER_RELEASED';
   ELSIF u.status='RESERVED' AND NEW.status='IN_TRANSIT' AND d.status='in_transit' THEN
     target:='IN_TRANSIT'; actor:=d.dispatched_by; movement:='TRANSFER_DISPATCHED';
   ELSIF u.status='IN_TRANSIT' AND NEW.status='RECEIVED' AND d.status='received' THEN
     target:='AVAILABLE'; actor:=d.received_by; movement:='TRANSFER_RECEIVED';
   ELSIF u.status='IN_TRANSIT' AND d.status='resolved' AND NEW.status IN ('RECEIVED','DAMAGED','LOST') THEN
     target:=CASE WHEN NEW.status='RECEIVED' THEN 'AVAILABLE' ELSE NEW.status END;
     actor:=d.resolved_by; movement:='TRANSFER_'||NEW.status;
   END IF;
 END IF;
 IF actor IS NULL THEN RAISE EXCEPTION 'Invalid unit transition' USING ERRCODE='23514'; END IF;
 UPDATE inventory_units SET status=target,updated_at=clock_timestamp(),
 branch_id=CASE WHEN NEW.status IN ('RECEIVED','DAMAGED') THEN d.destination_branch_id ELSE u.branch_id END
 WHERE tenant_id=u.tenant_id AND id=u.id;
 IF target='AVAILABLE' THEN
   INSERT INTO branch_inventory(tenant_id,branch_id,product_id,quantity)
   VALUES(u.tenant_id,CASE WHEN NEW.status='RECEIVED' THEN d.destination_branch_id ELSE u.branch_id END,u.product_id,1)
   ON CONFLICT(branch_id,product_id) DO UPDATE SET quantity=branch_inventory.quantity+1,updated_at=clock_timestamp();
 END IF;
 INSERT INTO inventory_movements(tenant_id,inventory_unit_id,movement_type,from_branch_id,to_branch_id,previous_status,
 new_status,reference_type,reference_id,performed_by)
 VALUES(u.tenant_id,u.id,movement,d.source_branch_id,d.destination_branch_id,u.status,target,'STOCK_TRANSFER',d.id,actor);
 RETURN NEW;
END $$;
CREATE TRIGGER transfer_stock AFTER INSERT OR UPDATE ON stock_transfer_units FOR EACH ROW EXECUTE FUNCTION transfer_stock();
CREATE FUNCTION check_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d stock_transfers;
BEGIN
 SELECT * INTO STRICT d FROM stock_transfers WHERE tenant_id=NEW.tenant_id
 AND id=coalesce((to_jsonb(NEW)->>'stock_transfer_id')::uuid,NEW.id);
 IF NOT EXISTS(SELECT FROM stock_transfer_events WHERE tenant_id=d.tenant_id AND stock_transfer_id=d.id
   AND version=d.version AND new_status=d.status)
 OR (d.status IN ('discrepancy','received') AND NOT EXISTS(
   SELECT FROM stock_transfer_receipt_attempts WHERE tenant_id=d.tenant_id AND stock_transfer_id=d.id AND version=d.version
   AND receipt->>'outcome'=CASE WHEN d.status='received' THEN 'MATCHED' ELSE 'DISCREPANCY' END))
 OR (d.status='resolved' AND NOT EXISTS(
   SELECT FROM stock_transfer_events e JOIN stock_transfer_receipt_attempts r USING(tenant_id,stock_transfer_id)
   WHERE e.tenant_id=d.tenant_id AND e.stock_transfer_id=d.id AND e.version=d.version AND r.version=d.version-1
   AND e.actor_user_id=d.resolved_by AND e.metadata->'resolution'->>'attemptId'=r.id::text
   AND e.metadata->'resolution'->>'verified'='true' AND length(trim(e.metadata->'resolution'->>'reason'))>0))
 OR NOT EXISTS(SELECT FROM stock_transfer_items WHERE tenant_id=d.tenant_id AND stock_transfer_id=d.id)
 OR EXISTS(SELECT FROM stock_transfer_items i LEFT JOIN stock_transfer_units a
 ON a.tenant_id=i.tenant_id AND a.stock_transfer_id=i.stock_transfer_id AND a.stock_transfer_item_id=i.id
 WHERE i.tenant_id=d.tenant_id AND i.stock_transfer_id=d.id GROUP BY i.id
 HAVING count(a.inventory_unit_id)<>CASE WHEN d.approved_by IS NULL THEN 0 ELSE i.requested_quantity END
 OR bool_or(NOT CASE d.status WHEN 'approved' THEN a.status='RESERVED' WHEN 'cancelled' THEN a.status='RELEASED'
 WHEN 'received' THEN a.status='RECEIVED' WHEN 'resolved' THEN a.status IN ('RECEIVED','DAMAGED','LOST')
 ELSE a.status='IN_TRANSIT' END))
 THEN RAISE EXCEPTION 'Incomplete transfer' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER complete AFTER INSERT OR UPDATE ON stock_transfers DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION check_transfer();
CREATE CONSTRAINT TRIGGER complete AFTER INSERT ON stock_transfer_items DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION check_transfer();
INSERT INTO permissions(code,description) SELECT code,replace(code,':',' ') FROM unnest(ARRAY[${codes}]) code;
INSERT INTO role_permissions(role_id,permission_id)
 SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE p.code IN (${codes}) AND
 (r.name='MANAGER' AND p.code<>'stock_transfer:resolve' OR r.name='OWNER' AND p.code IN ('stock_transfer:view','stock_transfer:history','stock_transfer:resolve'));
`);

export const down = pgm => pgm.sql(`
DO $$ BEGIN IF EXISTS(SELECT FROM stock_transfers) THEN RAISE EXCEPTION 'Preserve transfer history'; END IF; END $$;
DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
DELETE FROM permissions WHERE code IN (${codes});
DROP TRIGGER freeze_imei ON inventory_unit_identifiers;
DROP TRIGGER transfer_identity ON inventory_units;
DROP TRIGGER return_inventory ON inventory_units;
CREATE TRIGGER return_inventory BEFORE UPDATE ON inventory_units FOR EACH ROW EXECUTE FUNCTION return_inventory();
DROP TRIGGER protect_transfer_history ON inventory_movements;
DROP INDEX original_once,transfer_once;
ALTER TABLE inventory_movements DROP CONSTRAINT movement_shape,
 ADD CONSTRAINT movement_once UNIQUE(tenant_id,inventory_unit_id,movement_type),
 ADD CONSTRAINT movement_shape CHECK(${original});
DROP TABLE stock_transfer_idempotency,stock_transfer_receipt_attempts,stock_transfer_events,stock_transfer_units,stock_transfer_items,stock_transfers;
DROP FUNCTION transfer_membership(),freeze_inventory_imei(),transfer_transition(),transfer_stock(),check_transfer();
`);
