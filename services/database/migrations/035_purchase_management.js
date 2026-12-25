export const up = pgm => pgm.sql(`
CREATE TABLE purchase_counters (
    tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
    last_number bigint NOT NULL CHECK(last_number>0)
);
ALTER TABLE purchases
    ADD reference_number text,
    ADD created_by uuid, ADD submitted_at timestamptz,
    ADD approved_by uuid, ADD approved_at timestamptz,
    ADD rejected_by uuid, ADD rejected_at timestamptz, ADD rejection_reason text,
    ADD received_at timestamptz, ADD updated_by uuid, ADD updated_at timestamptz,
    ADD version integer NOT NULL DEFAULT 1 CHECK(version>0),
    ADD idempotency_key varchar(100), ADD request_hash text,
    ADD FOREIGN KEY(tenant_id,created_by) REFERENCES users(tenant_id,id),
    ADD FOREIGN KEY(tenant_id,approved_by) REFERENCES users(tenant_id,id),
    ADD FOREIGN KEY(tenant_id,rejected_by) REFERENCES users(tenant_id,id),
    ADD FOREIGN KEY(tenant_id,updated_by) REFERENCES users(tenant_id,id),
    ADD UNIQUE(tenant_id,created_by,idempotency_key),
    ADD UNIQUE(tenant_id,reference_number),
    ADD CONSTRAINT purchase_decision CHECK(created_by IS NULL OR
        ((status <> 'rejected' OR (rejected_by IS NOT NULL AND rejected_at IS NOT NULL AND length(trim(rejection_reason))>0 AND rejection_reason IS NOT NULL))
        AND (status NOT IN ('approved','received') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND manager_id IS NOT NULL))
        AND (status <> 'received' OR received_at IS NOT NULL)));
WITH numbered AS (
    SELECT id,row_number() OVER(PARTITION BY tenant_id ORDER BY created_at,id)::text n FROM purchases
)
UPDATE purchases p SET reference_number='PUR-'||lpad(n,greatest(6,length(n)),'0')
FROM numbered WHERE numbered.id=p.id;
INSERT INTO purchase_counters SELECT tenant_id,count(*) FROM purchases GROUP BY tenant_id;
ALTER TABLE purchases ALTER reference_number SET NOT NULL;
CREATE FUNCTION assign_purchase_reference() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n text;
BEGIN
    IF TG_OP='UPDATE' THEN
        IF (NEW.reference_number,NEW.tenant_id) IS DISTINCT FROM (OLD.reference_number,OLD.tenant_id) THEN
            RAISE EXCEPTION 'Immutable purchase reference' USING ERRCODE='23514';
        END IF;
    ELSE
        INSERT INTO purchase_counters VALUES(NEW.tenant_id,1)
        ON CONFLICT(tenant_id) DO UPDATE SET last_number=purchase_counters.last_number+1
        RETURNING last_number::text INTO n;
        NEW.reference_number='PUR-'||lpad(n,greatest(6,length(n)),'0');
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER purchase_reference BEFORE INSERT OR UPDATE ON purchases
    FOR EACH ROW EXECUTE FUNCTION assign_purchase_reference();
CREATE INDEX purchase_queue ON purchases(tenant_id,branch_id,status,created_at DESC);
CREATE INDEX purchase_vendor ON purchases(tenant_id,vendor_id);
ALTER TABLE purchase_items ADD UNIQUE(tenant_id,purchase_id,id),
    ADD CONSTRAINT positive_purchase_cost CHECK(unit_cost>0) NOT VALID;
CREATE TABLE purchase_item_units (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL, purchase_id uuid NOT NULL, purchase_item_id uuid NOT NULL,
    line_position integer NOT NULL CHECK(line_position>0),
    UNIQUE(tenant_id,id), UNIQUE(tenant_id,purchase_item_id,line_position),
    FOREIGN KEY(tenant_id,purchase_id,purchase_item_id) REFERENCES purchase_items(tenant_id,purchase_id,id) ON DELETE CASCADE
);
CREATE INDEX purchase_units_by_purchase ON purchase_item_units(tenant_id,purchase_id);
CREATE TABLE purchase_item_unit_identifiers (
    tenant_id uuid NOT NULL, purchase_item_unit_id uuid NOT NULL,
    identifier_type text NOT NULL CHECK(identifier_type IN ('SERIAL','IMEI')),
    identifier_value varchar(150) NOT NULL CHECK(identifier_value ~ '[^[:space:]]' AND identifier_value !~ '[[:cntrl:]]'),
    normalized_value text GENERATED ALWAYS AS (upper(btrim(identifier_value))) STORED,
    reservation_active boolean NOT NULL DEFAULT false,
    CHECK(identifier_type <> 'IMEI' OR identifier_value ~ '^[0-9]{15}$'),
    PRIMARY KEY(tenant_id,purchase_item_unit_id,identifier_type,normalized_value),
    FOREIGN KEY(tenant_id,purchase_item_unit_id) REFERENCES purchase_item_units(tenant_id,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX purchase_serial ON purchase_item_unit_identifiers(tenant_id,purchase_item_unit_id)
    WHERE identifier_type='SERIAL';
CREATE UNIQUE INDEX purchase_reservation ON purchase_item_unit_identifiers(tenant_id,identifier_type,normalized_value)
    WHERE reservation_active;
-- Legacy owner receipts must also respect outstanding purchase reservations.
CREATE FUNCTION protect_purchase_reservation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM purchase_item_unit_identifiers d
        JOIN purchase_item_units u ON u.tenant_id=d.tenant_id AND u.id=d.purchase_item_unit_id
        JOIN inventory_units i ON i.tenant_id=u.tenant_id AND i.id=NEW.inventory_unit_id
        WHERE d.tenant_id=NEW.tenant_id AND d.identifier_type=NEW.identifier_type
            AND d.normalized_value=upper(btrim(NEW.identifier_value)) AND d.reservation_active
            AND (u.purchase_id,u.purchase_item_id,u.line_position)
                IS DISTINCT FROM (i.purchase_id,i.purchase_item_id,i.line_position)) THEN
        RAISE EXCEPTION 'Reserved purchase identifier' USING ERRCODE='23505';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER purchase_reservation_guard BEFORE INSERT ON inventory_unit_identifiers
    FOR EACH ROW EXECUTE FUNCTION protect_purchase_reservation();
CREATE TABLE purchase_corrections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL,
    branch_id uuid NOT NULL, purchase_id uuid NOT NULL, corrected_by uuid NOT NULL,
    reason text NOT NULL CHECK(length(trim(reason))>0),
    previous_values jsonb NOT NULL,new_values jsonb NOT NULL,
    previous_version integer NOT NULL,new_version integer NOT NULL CHECK(new_version=previous_version+1),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY(tenant_id,purchase_id,branch_id) REFERENCES purchases(tenant_id,id,branch_id),
    FOREIGN KEY(tenant_id,corrected_by) REFERENCES users(tenant_id,id),
    UNIQUE(tenant_id,purchase_id,new_version)
);
`);

export const down = pgm => pgm.sql(`
DROP TRIGGER purchase_reservation_guard ON inventory_unit_identifiers;
DROP FUNCTION protect_purchase_reservation();
DROP TABLE purchase_corrections,purchase_item_unit_identifiers,purchase_item_units;
ALTER TABLE purchase_items DROP CONSTRAINT positive_purchase_cost,
    DROP CONSTRAINT purchase_items_tenant_id_purchase_id_id_key;
DROP TRIGGER purchase_reference ON purchases;
DROP FUNCTION assign_purchase_reference();
DROP TABLE purchase_counters;
DROP INDEX purchase_queue,purchase_vendor;
ALTER TABLE purchases DROP reference_number,DROP created_by,DROP submitted_at,DROP approved_by,
    DROP approved_at,DROP rejected_by,DROP rejected_at,DROP rejection_reason,DROP received_at,
    DROP updated_by,DROP updated_at,DROP version,DROP idempotency_key,DROP request_hash;
`);
