// Replay existing selections through the same stock checks without changing draft data.
const replay = action => `
    CREATE TRIGGER replay_draft_stock AFTER UPDATE OF position ON sale_draft_items
        FOR EACH ROW EXECUTE FUNCTION draft_stock('${action}');
    UPDATE sale_draft_items SET position=position WHERE inventory_unit_id IS NOT NULL;
    DROP TRIGGER replay_draft_stock ON sale_draft_items;
`;

export const up = pgm => pgm.sql(`
    LOCK TABLE sale_draft_items IN ACCESS EXCLUSIVE MODE;
    CREATE UNIQUE INDEX draft_unit_once ON sale_draft_items(tenant_id,inventory_unit_id)
        WHERE inventory_unit_id IS NOT NULL;

    CREATE FUNCTION draft_stock() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
        item sale_draft_items;
        unit inventory_units;
        reserving boolean := TG_ARGV[0]='reserve';
    BEGIN
        IF TG_OP='DELETE' THEN item:=OLD; ELSE item:=NEW; END IF;
        IF item.inventory_unit_id IS NULL THEN RETURN NULL; END IF;
        SELECT * INTO unit FROM inventory_units
            WHERE tenant_id=item.tenant_id AND id=item.inventory_unit_id AND product_id=item.product_id
            FOR UPDATE;
        IF NOT FOUND OR unit.status <> (CASE WHEN reserving THEN 'AVAILABLE' ELSE 'RESERVED' END)
            OR (reserving AND NOT EXISTS (
                SELECT FROM sale_drafts WHERE tenant_id=item.tenant_id AND id=item.draft_id
                    AND branch_id=unit.branch_id))
            OR EXISTS (SELECT FROM purchase_return_unit_claims
                WHERE tenant_id=item.tenant_id AND inventory_unit_id=unit.id)
        THEN RAISE EXCEPTION 'Draft stock conflict' USING ERRCODE='23514'; END IF;

        UPDATE inventory_units SET status=CASE WHEN reserving THEN 'RESERVED' ELSE 'AVAILABLE' END,
            updated_at=clock_timestamp() WHERE tenant_id=unit.tenant_id AND id=unit.id;
        UPDATE branch_inventory SET quantity=quantity+CASE WHEN reserving THEN -1 ELSE 1 END,
            updated_at=clock_timestamp()
            WHERE tenant_id=unit.tenant_id AND branch_id=unit.branch_id AND product_id=unit.product_id
                AND (NOT reserving OR quantity>0);
        IF NOT FOUND THEN RAISE EXCEPTION 'Missing draft stock' USING ERRCODE='23514'; END IF;
        RETURN NULL;
    END $$;

    ${replay("reserve")}
    CREATE TRIGGER reserve_draft_stock AFTER INSERT ON sale_draft_items
        FOR EACH ROW EXECUTE FUNCTION draft_stock('reserve');
    CREATE TRIGGER release_draft_stock AFTER DELETE ON sale_draft_items
        FOR EACH ROW EXECUTE FUNCTION draft_stock('release');
    CREATE TRIGGER protect_draft_stock BEFORE UPDATE OF tenant_id,draft_id,product_id,inventory_unit_id
        OR TRUNCATE ON sale_draft_items EXECUTE FUNCTION inventory_protect();
`);

export const down = pgm => pgm.sql(`
    LOCK TABLE sale_draft_items IN ACCESS EXCLUSIVE MODE;
    ${replay("release")}
    DROP TRIGGER protect_draft_stock ON sale_draft_items;
    DROP TRIGGER release_draft_stock ON sale_draft_items;
    DROP TRIGGER reserve_draft_stock ON sale_draft_items;
    DROP FUNCTION draft_stock();
    DROP INDEX draft_unit_once;
`);
