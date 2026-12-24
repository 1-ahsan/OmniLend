export const up = pgm => pgm.sql(`
LOCK TABLE branch_inventory IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
    IF EXISTS (SELECT FROM branch_inventory WHERE quantity <> 0) THEN
        RAISE EXCEPTION 'Unreconciled branch inventory';
    END IF;
END $$;

ALTER TABLE purchases ADD CONSTRAINT purchase_branch_origin UNIQUE(tenant_id,id,branch_id);
ALTER TABLE purchase_items ADD CONSTRAINT purchase_line_origin
    UNIQUE(tenant_id,id,purchase_id,product_id,quantity);

CREATE TABLE inventory_units (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    source_type text NOT NULL CHECK(source_type='PURCHASE'),
    origin_branch_id uuid NOT NULL,
    purchase_id uuid NOT NULL,
    purchase_item_id uuid NOT NULL,
    purchased_quantity integer NOT NULL,
    line_position integer NOT NULL CHECK(line_position BETWEEN 1 AND purchased_quantity),
    status text NOT NULL DEFAULT 'AVAILABLE' CHECK(status IN
        ('AVAILABLE','RESERVED','SOLD','IN_TRANSIT','DAMAGED','LOST','RETURNED_TO_VENDOR')),
    created_by uuid NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(tenant_id,id),
    UNIQUE(tenant_id,purchase_item_id,line_position),
    FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id),
    FOREIGN KEY(tenant_id,branch_id) REFERENCES branches(tenant_id,id),
    FOREIGN KEY(tenant_id,product_id) REFERENCES products(tenant_id,id),
    FOREIGN KEY(tenant_id,purchase_id,origin_branch_id) REFERENCES purchases(tenant_id,id,branch_id),
    FOREIGN KEY(tenant_id,purchase_item_id,purchase_id,product_id,purchased_quantity)
        REFERENCES purchase_items(tenant_id,id,purchase_id,product_id,quantity)
);
CREATE INDEX inventory_stock ON inventory_units(tenant_id,branch_id,product_id,status);
CREATE INDEX inventory_received ON inventory_units(tenant_id,received_at DESC,id);
CREATE INDEX inventory_purchase ON inventory_units(tenant_id,purchase_id);

CREATE TABLE inventory_unit_identifiers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    inventory_unit_id uuid NOT NULL,
    identifier_type text NOT NULL CHECK(identifier_type IN ('SERIAL','IMEI')),
    identifier_value varchar(150) NOT NULL CHECK(identifier_value ~ '[^[:space:]]'
        AND identifier_value !~ '[[:cntrl:]]'),
    normalized_value text GENERATED ALWAYS AS (upper(btrim(identifier_value))) STORED,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK(identifier_type <> 'IMEI' OR identifier_value ~ '^[0-9]{15}$'),
    FOREIGN KEY(tenant_id,inventory_unit_id) REFERENCES inventory_units(tenant_id,id),
    UNIQUE(tenant_id,identifier_type,normalized_value)
);
CREATE UNIQUE INDEX inventory_one_serial ON inventory_unit_identifiers(tenant_id,inventory_unit_id)
    WHERE identifier_type='SERIAL';
CREATE INDEX inventory_identifier_owner ON inventory_unit_identifiers(tenant_id,inventory_unit_id);

CREATE TABLE inventory_movements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    inventory_unit_id uuid NOT NULL,
    movement_type text NOT NULL CHECK(movement_type='RECEIVED'),
    from_branch_id uuid CHECK(from_branch_id IS NULL),
    to_branch_id uuid NOT NULL,
    previous_status text CHECK(previous_status IS NULL),
    new_status text NOT NULL CHECK(new_status='AVAILABLE'),
    reference_type text NOT NULL CHECK(reference_type='PURCHASE'),
    reference_id uuid NOT NULL,
    performed_by uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,inventory_unit_id) REFERENCES inventory_units(tenant_id,id),
    FOREIGN KEY(tenant_id,performed_by) REFERENCES users(tenant_id,id),
    FOREIGN KEY(tenant_id,to_branch_id) REFERENCES branches(tenant_id,id),
    UNIQUE(tenant_id,inventory_unit_id)
);
CREATE INDEX inventory_history ON inventory_movements(tenant_id,created_at DESC,id);

CREATE FUNCTION inventory_protect() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Immutable inventory record' USING ERRCODE='23514';
END $$;
CREATE TRIGGER protect_units BEFORE UPDATE OR DELETE OR TRUNCATE ON inventory_units
    EXECUTE FUNCTION inventory_protect();
CREATE TRIGGER protect_identifiers BEFORE UPDATE OR DELETE OR TRUNCATE ON inventory_unit_identifiers
    EXECUTE FUNCTION inventory_protect();
CREATE TRIGGER protect_history BEFORE UPDATE OR DELETE OR TRUNCATE ON inventory_movements
    EXECUTE FUNCTION inventory_protect();
CREATE TRIGGER protect_summary BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON branch_inventory
    WHEN (pg_trigger_depth()=0) EXECUTE FUNCTION inventory_protect();

CREATE FUNCTION inventory_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status <> 'AVAILABLE' OR NEW.branch_id <> NEW.origin_branch_id THEN
        RAISE EXCEPTION 'Invalid receipt state' USING ERRCODE='23514';
    END IF;
    INSERT INTO inventory_movements(tenant_id,inventory_unit_id,movement_type,to_branch_id,
        new_status,reference_type,reference_id,performed_by)
    VALUES(NEW.tenant_id,NEW.id,'RECEIVED',NEW.branch_id,NEW.status,NEW.source_type,NEW.purchase_id,NEW.created_by);
    INSERT INTO branch_inventory(tenant_id,branch_id,product_id,quantity)
    VALUES(NEW.tenant_id,NEW.branch_id,NEW.product_id,1)
    ON CONFLICT(branch_id,product_id) DO UPDATE
        SET quantity=branch_inventory.quantity+1,updated_at=clock_timestamp();
    RETURN NEW;
END $$;
CREATE TRIGGER receive_unit AFTER INSERT ON inventory_units FOR EACH ROW EXECUTE FUNCTION inventory_receipt();

CREATE FUNCTION inventory_check_serial() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS(SELECT FROM inventory_unit_identifiers WHERE tenant_id=NEW.tenant_id
        AND inventory_unit_id=NEW.id AND identifier_type='SERIAL') THEN
        RAISE EXCEPTION 'Missing serial number' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER require_serial AFTER INSERT ON inventory_units
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION inventory_check_serial();
`);

export const down = pgm => pgm.sql(`
DO $$ BEGIN
    IF EXISTS(SELECT FROM inventory_units) THEN RAISE EXCEPTION 'Inventory history exists'; END IF;
END $$;
DROP TRIGGER protect_summary ON branch_inventory;
DROP TABLE inventory_movements, inventory_unit_identifiers, inventory_units;
DROP FUNCTION inventory_check_serial(), inventory_receipt(), inventory_protect();
ALTER TABLE purchases DROP CONSTRAINT purchase_branch_origin;
ALTER TABLE purchase_items DROP CONSTRAINT purchase_line_origin;
`);
