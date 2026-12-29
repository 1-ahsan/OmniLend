// Preserve the purchase, return and transfer cases from 042 on both paths.
const previous = `
 (movement_type='RECEIVED' AND from_branch_id IS NULL AND to_branch_id IS NOT NULL AND previous_status IS NULL
  AND new_status='AVAILABLE' AND reference_type='PURCHASE') OR
 (movement_type='RETURNED_TO_VENDOR' AND from_branch_id IS NOT NULL AND to_branch_id IS NULL
  AND previous_status IS NOT DISTINCT FROM 'AVAILABLE' AND new_status='RETURNED_TO_VENDOR' AND reference_type='PURCHASE_RETURN') OR
 (reference_type='STOCK_TRANSFER' AND movement_type IN ('TRANSFER_RESERVED','TRANSFER_RELEASED','TRANSFER_DISPATCHED','TRANSFER_RECEIVED','TRANSFER_LOST','TRANSFER_DAMAGED')
  AND from_branch_id IS NOT NULL AND to_branch_id IS NOT NULL AND from_branch_id<>to_branch_id)`;

export const up = pgm => pgm.sql(`
INSERT INTO permissions(code,description) VALUES ('sale:deliver','Confirm zero upfront delivery');
INSERT INTO role_permissions(role_id,permission_id)
 SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.name='DATA_OPERATOR' AND p.code='sale:deliver';

ALTER TABLE sales ADD delivered_at timestamptz, ADD delivered_by uuid, ADD delivery_key_hash bytea,
 ADD FOREIGN KEY(tenant_id,delivered_by) REFERENCES users(tenant_id,id),
 ADD CONSTRAINT sale_delivery_key UNIQUE(tenant_id,delivered_by,delivery_key_hash),
 ADD CHECK ((delivered_at IS NULL AND delivered_by IS NULL AND delivery_key_hash IS NULL) OR
    (delivered_at IS NOT NULL AND delivered_by IS NOT NULL AND source_draft_id IS NOT NULL
     AND status IN ('approved','completed') AND ((down_payment_due=0 AND delivery_key_hash IS NOT NULL
       AND octet_length(delivery_key_hash)=32) OR (down_payment_due>0 AND delivery_key_hash IS NULL))));

ALTER TABLE inventory_movements DROP CONSTRAINT movement_shape, ADD CONSTRAINT movement_shape
 CHECK (${previous} OR (reference_type='SALE' AND movement_type='SALE_ISSUED'
 AND from_branch_id IS NOT NULL AND to_branch_id IS NULL AND previous_status IS NOT DISTINCT FROM 'RESERVED'
 AND new_status='SOLD'));
CREATE TRIGGER protect_sale_movement BEFORE INSERT ON inventory_movements
 FOR EACH ROW WHEN (NEW.reference_type='SALE' AND pg_trigger_depth()=0) EXECUTE FUNCTION inventory_protect();

-- Only the first delivery update bypasses the original whole-row comparison.
DROP TRIGGER protect_sale_terms ON sales;
CREATE TRIGGER protect_sale_terms BEFORE INSERT OR DELETE ON sales FOR EACH ROW EXECUTE FUNCTION protect_sale_terms();
CREATE TRIGGER protect_sale_update BEFORE UPDATE ON sales FOR EACH ROW
 WHEN (OLD.delivered_at IS NOT NULL OR NEW.delivered_at IS NULL) EXECUTE FUNCTION protect_sale_terms();

CREATE FUNCTION guard_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' OR OLD.status<>'approved' OR OLD.source_draft_id IS NULL
    OR (to_jsonb(OLD)-ARRAY['delivered_at','delivered_by','delivery_key_hash']) IS DISTINCT FROM
       (to_jsonb(NEW)-ARRAY['delivered_at','delivered_by','delivery_key_hash'])
 THEN RAISE EXCEPTION 'Invalid delivery transition' USING ERRCODE='23514'; END IF;
 NEW.delivered_at:=clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER no_initial_delivery BEFORE INSERT ON sales FOR EACH ROW
 WHEN (NEW.delivered_at IS NOT NULL) EXECUTE FUNCTION guard_delivery();
CREATE TRIGGER guard_delivery BEFORE UPDATE ON sales FOR EACH ROW
 WHEN (OLD.delivered_at IS NULL AND NEW.delivered_at IS NOT NULL) EXECUTE FUNCTION guard_delivery();

CREATE FUNCTION issue_sale_stock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE line sale_items;
BEGIN
 FOR line IN SELECT * FROM sale_items WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.id ORDER BY inventory_unit_id LOOP
    UPDATE inventory_units SET status='SOLD',updated_at=NEW.delivered_at
      WHERE tenant_id=NEW.tenant_id AND branch_id=NEW.branch_id AND id=line.inventory_unit_id
        AND product_id=line.product_id AND status='RESERVED' AND NOT line.reservation_released;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invalid sale reservation' USING ERRCODE='23514'; END IF;
    INSERT INTO inventory_movements(tenant_id,inventory_unit_id,movement_type,from_branch_id,previous_status,
       new_status,reference_type,reference_id,performed_by,created_at)
    VALUES(NEW.tenant_id,line.inventory_unit_id,'SALE_ISSUED',NEW.branch_id,'RESERVED',
       'SOLD','SALE',NEW.id,NEW.delivered_by,NEW.delivered_at);
 END LOOP;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing sale lines' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER issue_sale_stock AFTER UPDATE ON sales FOR EACH ROW
 WHEN (OLD.delivered_at IS NULL AND NEW.delivered_at IS NOT NULL) EXECUTE FUNCTION issue_sale_stock();

-- Always offset from the original local month, never from the preceding clamped date.
CREATE FUNCTION sale_due_date(delivery timestamptz, period_no integer, preferred integer)
 RETURNS date LANGUAGE sql STRICT IMMUTABLE AS $$
 SELECT least(start_day+preferred-1,(start_day+interval '1 month')::date-1)
 FROM (SELECT (date_trunc('month',delivery AT TIME ZONE 'Asia/Karachi')
      +make_interval(months=>period_no))::date AS start_day) m
$$;

CREATE FUNCTION protect_original_schedule() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE doc sales;
BEGIN
 IF TG_OP='TRUNCATE' THEN
    IF EXISTS(SELECT FROM sales WHERE delivered_at IS NOT NULL AND total_amount>down_payment_due)
    THEN RAISE EXCEPTION 'Immutable original schedule' USING ERRCODE='23514'; END IF;
    RETURN NULL;
 END IF;
 IF TG_OP<>'INSERT' AND EXISTS(SELECT FROM sales WHERE tenant_id=OLD.tenant_id AND id=OLD.sale_id
       AND source_draft_id IS NOT NULL) THEN
    IF TG_OP='DELETE' OR (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status')
    THEN RAISE EXCEPTION 'Immutable original installment' USING ERRCODE='23514'; END IF;
    RETURN NEW;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 SELECT * INTO doc FROM sales WHERE tenant_id=NEW.tenant_id AND id=NEW.sale_id FOR SHARE;
 IF doc.source_draft_id IS NULL THEN RETURN NEW; END IF;
 IF TG_OP<>'INSERT' OR doc.delivered_at IS NULL OR doc.total_amount<=doc.down_payment_due
    OR NEW.installment_no>doc.repayment_months OR NEW.status<>'pending'
    OR NEW.due_date IS DISTINCT FROM sale_due_date(doc.delivered_at,NEW.installment_no,
        (doc.policy_snapshot#>>'{approval,dueDay}')::int)
 THEN RAISE EXCEPTION 'Invalid original installment' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_schedule_history BEFORE TRUNCATE ON sale_installments
 FOR EACH STATEMENT EXECUTE FUNCTION protect_original_schedule();
CREATE TRIGGER protect_original_schedule BEFORE INSERT OR UPDATE OR DELETE ON sale_installments
 FOR EACH ROW EXECUTE FUNCTION protect_original_schedule();

CREATE FUNCTION reconcile_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 balance bigint := ((NEW.total_amount-NEW.down_payment_due)*100)::bigint;
 periods integer := CASE WHEN balance=0 THEN 0 ELSE NEW.repayment_months END;
BEGIN
 IF (SELECT count(*) FROM sale_installments WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.id)<>periods
 THEN RAISE EXCEPTION 'Incorrect installment count' USING ERRCODE='23514'; END IF;
 IF periods=0 THEN RETURN NULL; END IF;
 IF EXISTS(SELECT FROM sale_installments WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.id
    AND amount*100<>balance/periods+CASE WHEN installment_no<=balance%periods THEN 1 ELSE 0 END)
 THEN RAISE EXCEPTION 'Unreconciled sale schedule' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER reconcile_delivery AFTER UPDATE ON sales DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.delivered_at IS NULL AND NEW.delivered_at IS NOT NULL)
 EXECUTE FUNCTION reconcile_delivery();
`);

export const down = pgm => pgm.sql(`
LOCK TABLE sales IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT FROM sales WHERE delivered_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Preserve sale delivery history';
 END IF;
END $$;
DROP TRIGGER reconcile_delivery ON sales;
DROP FUNCTION reconcile_delivery();
DROP TRIGGER protect_schedule_history ON sale_installments;
DROP TRIGGER protect_original_schedule ON sale_installments;
DROP FUNCTION protect_original_schedule();
DROP FUNCTION sale_due_date(timestamptz,integer,integer);
DROP TRIGGER issue_sale_stock ON sales;
DROP FUNCTION issue_sale_stock();
DROP TRIGGER guard_delivery ON sales;
DROP TRIGGER no_initial_delivery ON sales;
DROP FUNCTION guard_delivery();
DROP TRIGGER protect_sale_update ON sales;
DROP TRIGGER protect_sale_terms ON sales;
CREATE TRIGGER protect_sale_terms BEFORE INSERT OR UPDATE OR DELETE ON sales
 FOR EACH ROW EXECUTE FUNCTION protect_sale_terms();
DROP TRIGGER protect_sale_movement ON inventory_movements;
ALTER TABLE inventory_movements DROP CONSTRAINT movement_shape, ADD CONSTRAINT movement_shape CHECK(${previous});
ALTER TABLE sales DROP delivered_at, DROP delivered_by, DROP delivery_key_hash;
DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code='sale:deliver');
DELETE FROM permissions WHERE code='sale:deliver';
`);
