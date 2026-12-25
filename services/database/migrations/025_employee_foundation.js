export const up = pgm => {
    pgm.sql(`
        ALTER TABLE employees
            ADD COLUMN designation_id UUID,
            ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            ADD COLUMN terminated_at TIMESTAMPTZ,
            ADD COLUMN terminated_by UUID,
            ADD COLUMN termination_reason TEXT,
            ADD CONSTRAINT fk_employee_designation FOREIGN KEY (tenant_id, designation_id)
                REFERENCES employee_designations(tenant_id, id),
            ADD CONSTRAINT fk_employee_terminator FOREIGN KEY (tenant_id, terminated_by)
                REFERENCES users(tenant_id, id);
        CREATE INDEX idx_employee_designation ON employees(tenant_id, designation_id);

        UPDATE employees e SET designation_id=d.id
        FROM employee_designations d
        WHERE d.tenant_id=e.tenant_id AND d.is_system AND d.is_login_eligible
          AND ((e.role='manager' AND d.system_code='BRANCH_MANAGER')
            OR (e.role='operator' AND d.system_code='DATA_OPERATOR'));

        CREATE FUNCTION validate_employee_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP='DELETE' THEN
                RAISE EXCEPTION 'Employee records must be retained' USING ERRCODE='23514';
            END IF;
            NEW.updated_at := clock_timestamp();
            IF TG_OP='UPDATE' AND ROW(NEW.tenant_id,NEW.branch_id,NEW.role,NEW.designation_id)
                IS NOT DISTINCT FROM ROW(OLD.tenant_id,OLD.branch_id,OLD.role,OLD.designation_id) THEN
                RETURN NEW;
            END IF;
            IF NEW.role='owner' AND NEW.designation_id IS NULL THEN RETURN NEW; END IF;
            IF TG_OP='UPDATE' AND NEW.designation_id IS NULL AND OLD.designation_id IS NULL
                AND NEW.role=OLD.role AND NEW.role IN ('agent','other') THEN RETURN NEW; END IF;
            PERFORM 1 FROM employee_designations d
            WHERE d.tenant_id=NEW.tenant_id AND d.id=NEW.designation_id AND d.is_active
              AND (d.branch_id IS NULL OR d.branch_id=NEW.branch_id)
              AND ((NEW.role='manager' AND d.is_login_eligible AND d.system_code='BRANCH_MANAGER')
                OR (NEW.role='operator' AND d.is_login_eligible AND d.system_code='DATA_OPERATOR')
                OR (NEW.role IN ('other','agent') AND NOT d.is_login_eligible))
            FOR SHARE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Invalid employee designation or scope' USING ERRCODE='23514';
            END IF;
            RETURN NEW;
        END $$;
        CREATE TRIGGER employee_assignment BEFORE INSERT OR UPDATE OR DELETE ON employees
            FOR EACH ROW EXECUTE FUNCTION validate_employee_assignment();

        CREATE FUNCTION preserve_designation_scope() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'Designation scope and login classification are immutable' USING ERRCODE='23514';
        END $$;
        CREATE TRIGGER designation_scope BEFORE UPDATE ON employee_designations
            FOR EACH ROW WHEN (ROW(OLD.branch_id, OLD.system_code, OLD.is_login_eligible)
                IS DISTINCT FROM ROW(NEW.branch_id, NEW.system_code, NEW.is_login_eligible))
            EXECUTE FUNCTION preserve_designation_scope();

        CREATE TYPE employee_history_scope AS RANGE (subtype = uuid);
        CREATE TABLE employee_branch_history (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL,
            employee_id UUID NOT NULL,
            branch_id UUID NOT NULL,
            effective_from TIMESTAMPTZ NOT NULL,
            effective_to TIMESTAMPTZ,
            changed_by UUID,
            reason TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            FOREIGN KEY (tenant_id, employee_id) REFERENCES employees(tenant_id,id),
            FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id,id),
            FOREIGN KEY (tenant_id, changed_by) REFERENCES users(tenant_id,id),
            CHECK (effective_to IS NULL OR effective_to > effective_from),
            EXCLUDE USING gist (
                employee_history_scope(employee_id,employee_id,'[]') WITH &&,
                tstzrange(effective_from,effective_to,'[)') WITH &&
            )
        );
        CREATE UNIQUE INDEX uq_employee_open_assignment ON employee_branch_history(tenant_id,employee_id)
            WHERE effective_to IS NULL;
        CREATE INDEX idx_employee_branch_period ON employee_branch_history(tenant_id,branch_id,effective_from DESC);
        CREATE INDEX idx_employee_assignments ON employee_branch_history(tenant_id,employee_id,effective_from DESC);

        CREATE TABLE employee_employment_history (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL,
            employee_id UUID NOT NULL,
            previous_status TEXT CHECK (previous_status IN ('active','inactive','terminated')),
            new_status TEXT NOT NULL CHECK (new_status IN ('active','inactive','terminated')),
            changed_by UUID,
            reason TEXT NOT NULL,
            effective_at TIMESTAMPTZ NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            FOREIGN KEY (tenant_id, employee_id) REFERENCES employees(tenant_id,id),
            FOREIGN KEY (tenant_id, changed_by) REFERENCES users(tenant_id,id),
            CHECK (previous_status IS DISTINCT FROM new_status)
        );
        CREATE INDEX idx_employee_status_history ON employee_employment_history(tenant_id,employee_id,effective_at DESC);
        CREATE INDEX idx_tenant_status_history ON employee_employment_history(tenant_id,new_status,effective_at DESC);

        INSERT INTO employee_branch_history(tenant_id,employee_id,branch_id,effective_from,reason)
        SELECT tenant_id,id,branch_id,statement_timestamp(),'migration_baseline'
        FROM employees WHERE branch_id IS NOT NULL;
        INSERT INTO employee_employment_history(tenant_id,employee_id,new_status,effective_at,reason)
        SELECT tenant_id,id,employment_status,statement_timestamp(),'migration_baseline' FROM employees;

        CREATE FUNCTION preserve_employee_history() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP='UPDATE' AND TG_TABLE_NAME='employee_branch_history' THEN
                IF OLD.effective_to IS NULL AND NEW.effective_to IS NOT NULL AND
                   (to_jsonb(OLD)-'effective_to')=(to_jsonb(NEW)-'effective_to') THEN RETURN NEW; END IF;
            END IF;
            RAISE EXCEPTION 'Employee history must be retained' USING ERRCODE='23514';
        END $$;
        CREATE TRIGGER retain_branch_history BEFORE UPDATE OR DELETE ON employee_branch_history
            FOR EACH ROW EXECUTE FUNCTION preserve_employee_history();
        CREATE TRIGGER retain_employment_history BEFORE UPDATE OR DELETE ON employee_employment_history
            FOR EACH ROW EXECUTE FUNCTION preserve_employee_history();

        DO $$
        DECLARE unresolved bigint;
        BEGIN
            SELECT count(*) INTO unresolved FROM employees WHERE designation_id IS NULL AND role <> 'owner';
            RAISE NOTICE 'Legacy staff without a confirmed designation: %', unresolved;
        END $$;
    `);
};

export const down = pgm => {
    pgm.sql(`
        DROP TABLE employee_employment_history, employee_branch_history;
        DROP FUNCTION preserve_employee_history();
        DROP TYPE employee_history_scope;
        DROP TRIGGER designation_scope ON employee_designations;
        DROP FUNCTION preserve_designation_scope();
        DROP TRIGGER employee_assignment ON employees;
        DROP FUNCTION validate_employee_assignment();
        ALTER TABLE employees DROP COLUMN designation_id, DROP COLUMN updated_at,
            DROP COLUMN terminated_at, DROP COLUMN terminated_by, DROP COLUMN termination_reason;
    `);
};
