export const up = pgm => pgm.sql(`
ALTER TABLE sale_items ADD inventory_unit_id uuid, ADD reservation_released boolean NOT NULL DEFAULT false,
    ADD FOREIGN KEY(tenant_id,inventory_unit_id) REFERENCES inventory_units(tenant_id,id),
    ADD CHECK (inventory_unit_id IS NULL OR (quantity=1 AND installment_plan_id IS NULL AND unit_price>0));
CREATE UNIQUE INDEX sale_unit_once ON sale_items(tenant_id,inventory_unit_id)
    WHERE inventory_unit_id IS NOT NULL AND NOT reservation_released;

-- A validated sale line already owns this exact hold when the source draft cascades.
CREATE FUNCTION sale_owns_hold(item sale_draft_items) RETURNS boolean LANGUAGE sql AS $$
    SELECT EXISTS (SELECT FROM sales s JOIN sale_items i ON (i.tenant_id,i.sale_id)=(s.tenant_id,s.id)
        WHERE s.tenant_id=item.tenant_id AND s.source_draft_id=item.draft_id
          AND i.inventory_unit_id=item.inventory_unit_id AND NOT i.reservation_released)
$$;
DROP TRIGGER release_draft_stock ON sale_draft_items;
CREATE TRIGGER release_draft_stock AFTER DELETE ON sale_draft_items
    FOR EACH ROW WHEN (NOT sale_owns_hold(OLD)) EXECUTE FUNCTION draft_stock('release');

CREATE FUNCTION sale_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE doc sales;
BEGIN
    IF TG_OP='INSERT' THEN
        SELECT * INTO STRICT doc FROM sales WHERE tenant_id=NEW.tenant_id AND id=NEW.sale_id FOR UPDATE;
        IF doc.source_draft_id IS NULL AND NEW.inventory_unit_id IS NULL THEN RETURN NEW; END IF;
        IF doc.status='approved' AND NOT NEW.reservation_released AND EXISTS (
            SELECT FROM sale_draft_items d JOIN inventory_units u
              ON (u.tenant_id,u.id,u.product_id)=(d.tenant_id,d.inventory_unit_id,d.product_id)
            WHERE d.tenant_id=doc.tenant_id AND d.draft_id=doc.source_draft_id AND u.branch_id=doc.branch_id
              AND u.status='RESERVED' AND d.inventory_unit_id=NEW.inventory_unit_id
              AND d.product_id=NEW.product_id AND d.selling_price=NEW.unit_price FOR UPDATE OF u
        ) THEN RETURN NEW; END IF;
    ELSIF OLD.inventory_unit_id IS NULL THEN
        IF TG_OP='DELETE' THEN RETURN OLD; END IF;
        IF NEW.inventory_unit_id IS NULL AND NEW.sale_id=OLD.sale_id AND NEW.tenant_id=OLD.tenant_id THEN RETURN NEW; END IF;
    ELSIF TG_OP='UPDATE' AND pg_trigger_depth()>1 AND NOT OLD.reservation_released AND NEW.reservation_released
        AND (to_jsonb(OLD)-ARRAY['reservation_released','subtotal']) =
            (to_jsonb(NEW)-ARRAY['reservation_released','subtotal']) THEN
        SELECT * INTO STRICT doc FROM sales WHERE tenant_id=OLD.tenant_id AND id=OLD.sale_id AND status='cancelled';
        UPDATE inventory_units SET status='AVAILABLE',updated_at=clock_timestamp()
            WHERE tenant_id=doc.tenant_id AND branch_id=doc.branch_id AND id=OLD.inventory_unit_id
              AND product_id=OLD.product_id AND status='RESERVED';
        IF NOT FOUND THEN RAISE EXCEPTION 'Sale hold unavailable' USING ERRCODE='23514'; END IF;
        UPDATE branch_inventory SET quantity=quantity+1,updated_at=clock_timestamp()
            WHERE tenant_id=doc.tenant_id AND branch_id=doc.branch_id AND product_id=OLD.product_id;
        IF FOUND THEN RETURN NEW; END IF;
    END IF;
    RAISE EXCEPTION 'Protected sale line' USING ERRCODE='23514';
END $$;
CREATE TRIGGER sale_line_guard BEFORE INSERT OR UPDATE OR DELETE ON sale_items
    FOR EACH ROW EXECUTE FUNCTION sale_line_guard();

CREATE FUNCTION sale_reservations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' THEN
        IF EXISTS(SELECT FROM sale_drafts WHERE tenant_id=NEW.tenant_id AND id=NEW.source_draft_id)
            OR NEW.total_amount IS DISTINCT FROM (SELECT sum(subtotal) FROM sale_items
                WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.id AND inventory_unit_id IS NOT NULL)
        THEN RAISE EXCEPTION 'Incomplete sale handoff' USING ERRCODE='23514'; END IF;
    ELSE
        UPDATE sale_items SET reservation_released=true WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.id;
        IF NOT FOUND THEN RAISE EXCEPTION 'Sale lines missing' USING ERRCODE='23514'; END IF;
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER require_sale_handoff AFTER INSERT ON sales DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (NEW.source_draft_id IS NOT NULL) EXECUTE FUNCTION sale_reservations();
CREATE TRIGGER release_sale_stock AFTER UPDATE OF status ON sales
    FOR EACH ROW WHEN (NEW.source_draft_id IS NOT NULL AND NEW.status='cancelled') EXECUTE FUNCTION sale_reservations();
`);

export const down = pgm => pgm.sql(`
DO $$ BEGIN
    IF EXISTS(SELECT FROM sales WHERE source_draft_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Preserve sale reservation history';
    END IF;
END $$;
DROP TRIGGER release_sale_stock ON sales;
DROP TRIGGER require_sale_handoff ON sales;
DROP FUNCTION sale_reservations();
DROP TRIGGER sale_line_guard ON sale_items;
DROP FUNCTION sale_line_guard();
DROP TRIGGER release_draft_stock ON sale_draft_items;
CREATE TRIGGER release_draft_stock AFTER DELETE ON sale_draft_items
    FOR EACH ROW EXECUTE FUNCTION draft_stock('release');
DROP FUNCTION sale_owns_hold(sale_draft_items);
ALTER TABLE sale_items DROP inventory_unit_id, DROP reservation_released;
`);
