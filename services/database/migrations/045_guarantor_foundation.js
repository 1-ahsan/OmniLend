export const up = pgm => pgm.sql(`
    SET LOCAL TIME ZONE 'Asia/Karachi';
    CREATE TABLE guarantors (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        person_id uuid NOT NULL,
        established_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        first_sale_id uuid NOT NULL,
        UNIQUE (tenant_id,person_id),
        FOREIGN KEY (tenant_id,person_id) REFERENCES persons(tenant_id,id)
    );

    CREATE TABLE sale_guarantors (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        sale_id uuid NOT NULL,
        person_id uuid NOT NULL,
        customer_id uuid NOT NULL,
        branch_id uuid NOT NULL,
        approved_by uuid NOT NULL,
        approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        UNIQUE (tenant_id,sale_id,person_id),
        FOREIGN KEY (tenant_id,person_id) REFERENCES guarantors(tenant_id,person_id),
        FOREIGN KEY (tenant_id,customer_id) REFERENCES customers(tenant_id,id),
        FOREIGN KEY (tenant_id,branch_id) REFERENCES branches(tenant_id,id),
        FOREIGN KEY (tenant_id,approved_by) REFERENCES users(tenant_id,id),
        FOREIGN KEY (tenant_id,sale_id) REFERENCES sales(tenant_id,id) DEFERRABLE INITIALLY DEFERRED
    );
    CREATE INDEX guarantee_history ON sale_guarantors(tenant_id,person_id,approved_at,id);
    ALTER TABLE guarantors ADD CONSTRAINT first_guarantee
        FOREIGN KEY (tenant_id,first_sale_id,person_id)
        REFERENCES sale_guarantors(tenant_id,sale_id,person_id) DEFERRABLE INITIALLY DEFERRED;

    -- Each relationship has its own approval check, including later role transitions.
    DROP TRIGGER person_approval ON persons;
    CREATE FUNCTION require_person_relationship() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF NOT EXISTS (SELECT FROM customers WHERE tenant_id=NEW.tenant_id AND person_id=NEW.id)
           AND NOT EXISTS (SELECT FROM guarantors WHERE tenant_id=NEW.tenant_id AND person_id=NEW.id)
        THEN RAISE EXCEPTION 'Approved relationship required' USING ERRCODE='23514'; END IF;
        RETURN NULL;
    END $$;
    CREATE CONSTRAINT TRIGGER person_approval AFTER INSERT ON persons
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_person_relationship();

    CREATE FUNCTION require_customer_sale() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF TG_OP='UPDATE' AND OLD.person_id IS NOT DISTINCT FROM NEW.person_id THEN RETURN NULL; END IF;
        IF NOT EXISTS (
            SELECT FROM sales s JOIN users u ON u.tenant_id=s.tenant_id AND u.employee_id=s.manager_id
            JOIN roles r ON r.id=u.role_id AND r.name='MANAGER'
            WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.established_sale_id AND s.customer_id=NEW.id
              AND s.branch_id=NEW.established_branch_id AND u.id=NEW.established_by AND s.status='approved'
        ) THEN RAISE EXCEPTION 'Approved sale required' USING ERRCODE='23514'; END IF;
        RETURN NULL;
    END $$;
    CREATE CONSTRAINT TRIGGER customer_approval AFTER INSERT OR UPDATE OF person_id ON customers
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.person_id IS NOT NULL)
        EXECUTE FUNCTION require_customer_sale();

    CREATE FUNCTION require_approved_guarantee() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF NOT EXISTS (
            SELECT FROM sales s JOIN customers c ON (c.tenant_id,c.id)=(s.tenant_id,s.customer_id)
            JOIN users u ON u.tenant_id=s.tenant_id AND u.employee_id=s.manager_id
            JOIN roles r ON r.id=u.role_id AND r.name='MANAGER'
            JOIN employees e ON e.tenant_id=s.tenant_id AND e.id=s.manager_id AND e.branch_id=s.branch_id
            WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.sale_id AND s.branch_id=NEW.branch_id
              AND s.customer_id=NEW.customer_id AND c.person_id<>NEW.person_id
              AND s.status='approved' AND u.id=NEW.approved_by
        ) THEN RAISE EXCEPTION 'Invalid guarantee approval' USING ERRCODE='23514'; END IF;
        RETURN NULL;
    END $$;
    CREATE CONSTRAINT TRIGGER guarantee_approval AFTER INSERT ON sale_guarantors
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_approved_guarantee();

    CREATE FUNCTION protect_guarantee_history() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF TG_OP='INSERT' THEN
            IF NOT EXISTS (SELECT FROM sales WHERE tenant_id=NEW.tenant_id AND id=NEW.sale_id)
                THEN RETURN NEW; END IF;
        ELSIF TG_TABLE_NAME='sales' THEN
            IF (OLD.customer_id,OLD.branch_id,OLD.manager_id) IS NOT DISTINCT FROM
               (NEW.customer_id,NEW.branch_id,NEW.manager_id)
               OR NOT EXISTS (SELECT FROM sale_guarantors WHERE tenant_id=OLD.tenant_id AND sale_id=OLD.id)
                THEN RETURN NEW; END IF;
        END IF;
        RAISE EXCEPTION 'Immutable guarantee history' USING ERRCODE='23514';
    END $$;
    CREATE TRIGGER immutable_guarantor BEFORE UPDATE OR DELETE ON guarantors
        FOR EACH ROW EXECUTE FUNCTION protect_guarantee_history();
    CREATE TRIGGER immutable_participation BEFORE INSERT OR UPDATE OR DELETE ON sale_guarantors
        FOR EACH ROW EXECUTE FUNCTION protect_guarantee_history();
    CREATE TRIGGER guaranteed_sale BEFORE UPDATE OF customer_id,branch_id,manager_id ON sales
        FOR EACH ROW EXECUTE FUNCTION protect_guarantee_history();

    INSERT INTO permissions(code,description) VALUES
        ('guarantor:view','Discover guarantor relationships'),
        ('guarantor:history','Read scoped guarantee participation'),
        ('guarantor:establish','Establish guarantees during branch sale approval');
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE (p.code='guarantor:view' AND r.name IN ('OWNER','MANAGER','DATA_OPERATOR'))
           OR (p.code='guarantor:history' AND r.name IN ('OWNER','MANAGER'))
           OR (p.code='guarantor:establish' AND r.name='MANAGER');
`);

export const down = pgm => pgm.sql(`
    SET LOCAL TIME ZONE 'Asia/Karachi';
    DO $$ BEGIN
        IF EXISTS (SELECT FROM guarantors) THEN RAISE EXCEPTION 'Cannot discard guarantee history'; END IF;
    END $$;
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions
        WHERE code IN ('guarantor:view','guarantor:history','guarantor:establish'));
    DELETE FROM permissions WHERE code IN ('guarantor:view','guarantor:history','guarantor:establish');
    DROP TRIGGER guaranteed_sale ON sales;
    DROP TRIGGER customer_approval ON customers;
    DROP TRIGGER person_approval ON persons;
    CREATE CONSTRAINT TRIGGER person_approval AFTER INSERT ON persons
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_customer_approval();
    DROP TABLE sale_guarantors,guarantors;
    DROP FUNCTION require_person_relationship(),require_customer_sale(),require_approved_guarantee(),protect_guarantee_history();
`);
