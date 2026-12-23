export const up = pgm => pgm.sql(`
    ALTER TABLE vendors
        ADD vendor_code text,
        ADD contact_person varchar(150),
        ADD alternate_phone varchar(30),
        ADD city varchar(100),
        ADD cnic_ntn varchar(30),
        ADD notes text,
        ADD is_active boolean NOT NULL DEFAULT true,
        ADD created_by uuid,
        ADD updated_at timestamptz,
        ADD FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id);

    CREATE TABLE vendor_code_counters (
        tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
        last_number bigint NOT NULL CHECK (last_number > 0)
    );

    -- Legacy contact, location and creator may be unknown. Only assign codes and timestamps.
    WITH ranked AS (
        SELECT id, tenant_id, row_number() OVER (PARTITION BY tenant_id ORDER BY created_at, id) AS n
        FROM vendors
    ), assigned AS (
        UPDATE vendors v SET vendor_code = 'VND-' || lpad(n::text, greatest(6,length(n::text)), '0'),
            updated_at = v.created_at
        FROM ranked r WHERE r.id = v.id RETURNING r.tenant_id, r.n
    )
    INSERT INTO vendor_code_counters SELECT tenant_id, max(n) FROM assigned GROUP BY tenant_id;

    ALTER TABLE vendors ALTER vendor_code SET NOT NULL, ALTER updated_at SET NOT NULL,
        ALTER updated_at SET DEFAULT now(), ADD UNIQUE (tenant_id, vendor_code);

    CREATE FUNCTION manage_vendor_identity() RETURNS trigger LANGUAGE plpgsql AS $body$
    DECLARE n bigint;
    BEGIN
        IF TG_OP = 'UPDATE' THEN
            IF (NEW.tenant_id, NEW.id, NEW.vendor_code, NEW.created_by, NEW.created_at)
                IS DISTINCT FROM (OLD.tenant_id, OLD.id, OLD.vendor_code, OLD.created_by, OLD.created_at) THEN
                RAISE EXCEPTION 'Immutable vendor identity' USING ERRCODE='23514';
            END IF;
            NEW.updated_at := clock_timestamp();
            RETURN NEW;
        END IF;
        IF NEW.created_by IS NULL OR nullif(trim(NEW.name),'') IS NULL
           OR nullif(trim(NEW.contact_person),'') IS NULL OR nullif(trim(NEW.contact),'') IS NULL
           OR nullif(trim(NEW.location),'') IS NULL THEN
            RAISE EXCEPTION 'Incomplete vendor' USING ERRCODE='23514';
        END IF;
        INSERT INTO vendor_code_counters VALUES (NEW.tenant_id, 1)
        ON CONFLICT (tenant_id) DO UPDATE SET last_number = vendor_code_counters.last_number + 1
        RETURNING last_number INTO n;
        NEW.vendor_code := 'VND-' || lpad(n::text, greatest(6,length(n::text)), '0');
        RETURN NEW;
    END $body$;
    CREATE TRIGGER vendor_identity BEFORE INSERT OR UPDATE ON vendors
        FOR EACH ROW EXECUTE FUNCTION manage_vendor_identity();

    INSERT INTO permissions(code, description) VALUES
        ('vendor:view','View vendors'), ('vendor:create','Create vendors'),
        ('vendor:update','Update vendors'), ('vendor:deactivate','Deactivate vendors'),
        ('vendor:reactivate','Reactivate vendors');
    INSERT INTO role_permissions(role_id, permission_id)
        SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
        WHERE p.code IN ('vendor:view','vendor:create','vendor:update','vendor:deactivate','vendor:reactivate')
        AND (r.name IN ('OWNER','MANAGER') OR (r.name='DATA_OPERATOR' AND p.code='vendor:view'));
`);

export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions
        WHERE code IN ('vendor:view','vendor:create','vendor:update','vendor:deactivate','vendor:reactivate'));
    DELETE FROM permissions WHERE code IN ('vendor:view','vendor:create','vendor:update','vendor:deactivate','vendor:reactivate');
    DROP TRIGGER vendor_identity ON vendors;
    DROP FUNCTION manage_vendor_identity();
    DROP TABLE vendor_code_counters;
    ALTER TABLE vendors DROP vendor_code, DROP contact_person, DROP alternate_phone, DROP city,
        DROP cnic_ntn, DROP notes, DROP is_active, DROP created_by, DROP updated_at;
`);
