export const up = pgm => pgm.sql(`
    SET LOCAL TIME ZONE 'Asia/Karachi';
    CREATE TABLE person_key_checks (
        purpose text NOT NULL CHECK (purpose IN ('lookup','encryption')),
        version integer NOT NULL CHECK (version > 0),
        fingerprint bytea NOT NULL UNIQUE,
        PRIMARY KEY (purpose,version)
    );
    CREATE UNIQUE INDEX person_single_lookup ON person_key_checks(purpose) WHERE purpose='lookup';

    CREATE TABLE persons (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL REFERENCES tenants(id),
        name varchar(150) NOT NULL CHECK (btrim(name)<>''),
        father_name varchar(150),
        cnic_encrypted bytea NOT NULL CHECK (octet_length(cnic_encrypted)=41),
        encryption_version integer NOT NULL CHECK (encryption_version>0),
        cnic_lookup bytea NOT NULL CHECK (octet_length(cnic_lookup)=32),
        phone varchar(16) NOT NULL CHECK (phone ~ '^[+]?[0-9]{10,15}$'),
        alternate_phone varchar(16) CHECK (alternate_phone ~ '^[+]?[0-9]{10,15}$'),
        email varchar(255),
        address varchar(500) NOT NULL CHECK (btrim(address)<>''),
        income numeric(12,2) CHECK (income BETWEEN 0 AND 9999999999.99),
        occupation varchar(100), living_situation varchar(100),
        education_level varchar(100), marital_status varchar(30),
        created_by uuid NOT NULL, updated_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        version integer NOT NULL DEFAULT 1 CHECK (version>0),
        UNIQUE (tenant_id,id), UNIQUE (tenant_id,cnic_lookup),
        FOREIGN KEY (tenant_id,created_by) REFERENCES users(tenant_id,id),
        FOREIGN KEY (tenant_id,updated_by) REFERENCES users(tenant_id,id)
    );
    CREATE INDEX person_name ON persons(tenant_id,lower(name),id);

    -- Existing rows remain unlinked until evidence and identity are reconciled.
    ALTER TABLE customers
        ADD person_id uuid, ADD established_at timestamptz, ADD established_by uuid,
        ADD established_branch_id uuid, ADD established_sale_id uuid,
        ADD UNIQUE (tenant_id,person_id),
        ADD FOREIGN KEY (tenant_id,person_id) REFERENCES persons(tenant_id,id),
        ADD FOREIGN KEY (tenant_id,established_by) REFERENCES users(tenant_id,id),
        ADD FOREIGN KEY (tenant_id,established_branch_id) REFERENCES branches(tenant_id,id),
        ADD FOREIGN KEY (tenant_id,established_sale_id) REFERENCES sales(tenant_id,id)
            DEFERRABLE INITIALLY DEFERRED,
        ADD CHECK (num_nonnulls(person_id,established_at,established_by,established_branch_id,established_sale_id)
            IN (0,5) AND (person_id IS NULL OR cnic IS NULL));

    CREATE FUNCTION protect_customer_link() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF NEW.cnic IS NOT NULL AND (TG_OP='INSERT' OR NEW.cnic IS DISTINCT FROM OLD.cnic) THEN
            RAISE EXCEPTION 'Use protected identity storage' USING ERRCODE='23514';
        END IF;
        IF TG_OP='UPDATE' AND OLD.person_id IS NOT NULL AND
            (OLD.person_id,OLD.established_at,OLD.established_by,OLD.established_branch_id,OLD.established_sale_id)
            IS DISTINCT FROM
            (NEW.person_id,NEW.established_at,NEW.established_by,NEW.established_branch_id,NEW.established_sale_id)
        THEN
            RAISE EXCEPTION 'Immutable customer relationship' USING ERRCODE='23514';
        END IF;
        RETURN NEW;
    END $$;
    CREATE TRIGGER customer_link BEFORE INSERT OR UPDATE ON customers
        FOR EACH ROW EXECUTE FUNCTION protect_customer_link();

    -- The caller inserts the sale after resolving its mandatory customer FK.
    CREATE FUNCTION check_customer_approval() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF NOT EXISTS (
            SELECT FROM customers c JOIN sales s ON (s.tenant_id,s.id)=(c.tenant_id,c.established_sale_id)
            JOIN users u ON (u.tenant_id,u.id)=(c.tenant_id,c.established_by)
            JOIN roles r ON r.id=u.role_id AND r.name='MANAGER'
            WHERE c.tenant_id=NEW.tenant_id AND c.person_id=NEW.id AND s.customer_id=c.id
              AND s.branch_id=c.established_branch_id AND s.manager_id=u.employee_id
              AND s.status='approved'
        ) THEN
            RAISE EXCEPTION 'Approved sale required' USING ERRCODE='23514';
        END IF;
        RETURN NULL;
    END $$;
    CREATE CONSTRAINT TRIGGER person_approval AFTER INSERT ON persons
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_customer_approval();
`);

export const down = pgm => pgm.sql(`
    SET LOCAL TIME ZONE 'Asia/Karachi';
    DO $$ BEGIN
        IF EXISTS (SELECT FROM persons) THEN RAISE EXCEPTION 'Cannot discard established identities'; END IF;
    END $$;
    DROP TRIGGER customer_link ON customers;
    DROP FUNCTION protect_customer_link();
    ALTER TABLE customers DROP person_id, DROP established_at, DROP established_by,
        DROP established_branch_id, DROP established_sale_id;
    DROP TABLE persons, person_key_checks;
    DROP FUNCTION check_customer_approval();
`);
