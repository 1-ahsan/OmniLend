export const up = pgm => {
    pgm.sql(`
        CREATE TYPE attendance_tenant_scope AS RANGE (subtype = uuid);
        CREATE TABLE attendance_policies (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL REFERENCES tenants(id),
            timezone TEXT NOT NULL DEFAULT 'Asia/Karachi',
            office_start TIME NOT NULL,
            office_end TIME NOT NULL,
            grace_minutes INTEGER NOT NULL CHECK (grace_minutes BETWEEN 0 AND 1439),
            effective_from DATE NOT NULL,
            effective_to DATE,
            created_by UUID NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            UNIQUE (tenant_id,id),
            FOREIGN KEY (tenant_id,created_by) REFERENCES users(tenant_id,id),
            CHECK (office_end < TIME '24:00' AND office_end - office_start > grace_minutes * INTERVAL '1 minute'),
            CHECK (effective_to IS NULL OR effective_to > effective_from),
            EXCLUDE USING gist (
                attendance_tenant_scope(tenant_id,tenant_id,'[]') WITH &&,
                daterange(effective_from,effective_to,'[)') WITH &&
            )
        );
        CREATE INDEX idx_attendance_versions ON attendance_policies(tenant_id,effective_from DESC);
        CREATE TABLE attendance_policy_working_days (
            tenant_id UUID NOT NULL,
            attendance_policy_id UUID NOT NULL,
            day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
            PRIMARY KEY (tenant_id,attendance_policy_id,day_of_week),
            FOREIGN KEY (tenant_id,attendance_policy_id) REFERENCES attendance_policies(tenant_id,id)
        );

        CREATE FUNCTION validate_attendance_version() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=NEW.timezone)
                OR NEW.timezone !~ '^(UTC|[A-Za-z_]+/[A-Za-z0-9_+/-]+)$' THEN
                RAISE EXCEPTION 'Invalid timezone' USING ERRCODE='23514';
            END IF;
            IF TG_OP='UPDATE' AND (OLD.effective_to IS NOT NULL OR
                (to_jsonb(NEW)-'effective_to') <> (to_jsonb(OLD)-'effective_to')) THEN
                RAISE EXCEPTION 'Published version is immutable' USING ERRCODE='23514';
            END IF;
            RETURN NEW;
        END $$;
        CREATE TRIGGER validate_attendance BEFORE INSERT OR UPDATE ON attendance_policies
            FOR EACH ROW EXECUTE FUNCTION validate_attendance_version();

        CREATE FUNCTION require_working_days() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE policy_id UUID;
        BEGIN
            IF TG_TABLE_NAME='attendance_policies' THEN
                policy_id := NEW.id;
            ELSE
                policy_id := OLD.attendance_policy_id;
            END IF;
            PERFORM 1 FROM attendance_policies WHERE id=policy_id FOR UPDATE;
            IF FOUND AND NOT EXISTS (SELECT 1 FROM attendance_policy_working_days
                                      WHERE attendance_policy_id=policy_id) THEN
                RAISE EXCEPTION 'Working days required' USING ERRCODE='23514';
            END IF;
            RETURN NULL;
        END $$;
        CREATE CONSTRAINT TRIGGER attendance_has_days AFTER INSERT ON attendance_policies
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_working_days();
        CREATE CONSTRAINT TRIGGER attendance_keeps_days AFTER DELETE OR UPDATE ON attendance_policy_working_days
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_working_days();

        INSERT INTO permissions(code,description) VALUES
            ('attendance-policy:view','View operational attendance-policy information'),
            ('attendance-policy:manage','Manage organization attendance-policy settings');
        INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE (r.name='OWNER' AND p.code IN ('attendance-policy:manage','attendance-policy:view'))
           OR (r.name IN ('MANAGER','DATA_OPERATOR') AND p.code='attendance-policy:view');
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN
            (SELECT id FROM permissions WHERE code IN ('attendance-policy:manage','attendance-policy:view'));
        DELETE FROM permissions WHERE code IN ('attendance-policy:manage','attendance-policy:view');
        DROP TABLE attendance_policy_working_days;
        DROP TABLE attendance_policies;
        DROP FUNCTION require_working_days();
        DROP FUNCTION validate_attendance_version();
        DROP TYPE attendance_tenant_scope;
    `);
};
