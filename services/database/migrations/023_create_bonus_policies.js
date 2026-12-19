export const up = pgm => {
    pgm.sql(`
        CREATE TYPE bonus_scope AS RANGE (subtype = uuid);
        CREATE TABLE bonus_policies (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL REFERENCES tenants(id),
            policy_key UUID NOT NULL DEFAULT gen_random_uuid(),
            name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
            description VARCHAR(500),
            bonus_type TEXT NOT NULL CHECK (bonus_type IN ('SALES','RECOVERY','TARGET_ACHIEVEMENT','OTHER')),
            calculation_type TEXT NOT NULL,
            fixed_amount NUMERIC(12,2),
            percentage NUMERIC(7,4),
            minimum_qualifying_amount NUMERIC(12,2) CHECK (minimum_qualifying_amount >= 0
                AND minimum_qualifying_amount <> 'NaN'),
            effective_from DATE NOT NULL,
            effective_to DATE,
            created_by UUID NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            published_in xid8 NOT NULL DEFAULT pg_current_xact_id(),
            discontinued_at TIMESTAMPTZ,
            discontinued_by UUID,
            UNIQUE (tenant_id,id),
            FOREIGN KEY (tenant_id,created_by) REFERENCES users(tenant_id,id),
            FOREIGN KEY (tenant_id,discontinued_by) REFERENCES users(tenant_id,id),
            CHECK ((calculation_type='FIXED_AMOUNT' AND fixed_amount IS NOT NULL
                    AND fixed_amount > 0 AND fixed_amount <> 'NaN' AND percentage IS NULL)
                OR (calculation_type='PERCENTAGE' AND fixed_amount IS NULL
                    AND percentage IS NOT NULL AND percentage > 0 AND percentage <= 100)),
            CHECK ((discontinued_at IS NULL AND discontinued_by IS NULL
                    AND (effective_to IS NULL OR effective_to > effective_from))
                OR (discontinued_at IS NOT NULL AND discontinued_by IS NOT NULL
                    AND effective_to IS NOT NULL AND effective_to >= effective_from)),
            EXCLUDE USING gist (
                bonus_scope(tenant_id,tenant_id,'[]') WITH &&,
                bonus_scope(policy_key,policy_key,'[]') WITH &&,
                daterange(effective_from,effective_to,'[)') WITH &&
            )
        );
        CREATE INDEX idx_bonus_history ON bonus_policies(tenant_id,policy_key,effective_from DESC);
        CREATE INDEX idx_bonus_list ON bonus_policies(tenant_id,bonus_type,effective_from DESC);
        CREATE TABLE bonus_policy_designations (
            tenant_id UUID NOT NULL,
            bonus_policy_id UUID NOT NULL,
            designation_id UUID NOT NULL,
            PRIMARY KEY (tenant_id,bonus_policy_id,designation_id),
            FOREIGN KEY (tenant_id,bonus_policy_id) REFERENCES bonus_policies(tenant_id,id),
            FOREIGN KEY (tenant_id,designation_id) REFERENCES employee_designations(tenant_id,id)
        );
        CREATE INDEX idx_designation_bonus ON bonus_policy_designations(tenant_id,designation_id,bonus_policy_id);

        CREATE FUNCTION require_bonus_designations() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF NOT EXISTS (SELECT FROM bonus_policy_designations
                WHERE tenant_id=NEW.tenant_id AND bonus_policy_id=NEW.id) THEN
                RAISE EXCEPTION 'A bonus policy requires designations' USING ERRCODE='23514';
            END IF;
            RETURN NULL;
        END $$;
        CREATE CONSTRAINT TRIGGER bonus_has_designations AFTER INSERT ON bonus_policies
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_bonus_designations();

        CREATE FUNCTION protect_bonus_history() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP='INSERT' THEN
                IF EXISTS (SELECT FROM bonus_policies WHERE tenant_id=NEW.tenant_id
                    AND id=NEW.bonus_policy_id AND published_in=pg_current_xact_id()) THEN
                    RETURN NEW;
                END IF;
            END IF;
            IF TG_OP='UPDATE' AND TG_TABLE_NAME='bonus_policies' THEN
                IF OLD.discontinued_at IS NULL AND NEW.effective_to IS NOT NULL
                    AND (OLD.effective_to IS NULL OR NEW.effective_to < OLD.effective_to)
                    AND (to_jsonb(NEW)-'effective_to'-'discontinued_at'-'discontinued_by') =
                        (to_jsonb(OLD)-'effective_to'-'discontinued_at'-'discontinued_by') THEN
                    RETURN NEW;
                END IF;
            END IF;
            RAISE EXCEPTION 'Bonus history is immutable' USING ERRCODE='23514';
        END $$;
        CREATE TRIGGER preserve_bonus_versions BEFORE UPDATE OR DELETE ON bonus_policies
            FOR EACH ROW EXECUTE FUNCTION protect_bonus_history();
        CREATE TRIGGER preserve_bonus_designations BEFORE INSERT OR UPDATE OR DELETE ON bonus_policy_designations
            FOR EACH ROW EXECUTE FUNCTION protect_bonus_history();

        INSERT INTO permissions(code,description) VALUES
            ('bonus-policy:view','View applicable bonus policies'),
            ('bonus-policy:manage','Manage bonus policies');
        INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE (r.name='OWNER' AND p.code IN ('bonus-policy:view','bonus-policy:manage'))
           OR (r.name='MANAGER' AND p.code='bonus-policy:view');
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN
            (SELECT id FROM permissions WHERE code IN ('bonus-policy:view','bonus-policy:manage'));
        DELETE FROM permissions WHERE code IN ('bonus-policy:view','bonus-policy:manage');
        DROP TABLE bonus_policy_designations;
        DROP TABLE bonus_policies;
        DROP FUNCTION require_bonus_designations();
        DROP FUNCTION protect_bonus_history();
        DROP TYPE bonus_scope;
    `);
};
