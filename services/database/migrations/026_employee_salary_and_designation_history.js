const common = ["view","create","update","deactivate","reactivate","terminate","designation","salary","reset-password","history"];
const owner = ["rehire","resolve-designation"];
const codes = [...common,...owner].map(action => `'employee:${action}'`).join(", ");

export const up = pgm => {
    pgm.sql(`
        ALTER TABLE salary_policies ADD CONSTRAINT uq_employee_salary_policy UNIQUE (tenant_id,id);
        CREATE FUNCTION guard_active_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF EXISTS (SELECT FROM employees e WHERE e.tenant_id=OLD.tenant_id
                AND e.employment_status='active' AND e.role<>'owner'
                AND CASE WHEN TG_TABLE_NAME='branches' THEN e.branch_id ELSE e.designation_id END=OLD.id)
            THEN
                RAISE EXCEPTION 'Active employee assignment' USING ERRCODE='23514',
                    CONSTRAINT='active_employee_assignment';
            END IF;
            RETURN NEW;
        END $$;
        CREATE TRIGGER protect_active_branch BEFORE UPDATE OF status,deleted_at ON branches
            FOR EACH ROW WHEN (OLD.status='active' AND OLD.deleted_at IS NULL
                AND (NEW.status<>'active' OR NEW.deleted_at IS NOT NULL))
            EXECUTE FUNCTION guard_active_assignment();
        CREATE TRIGGER protect_active_designation BEFORE UPDATE OF is_active ON employee_designations
            FOR EACH ROW WHEN (OLD.is_active AND NOT NEW.is_active)
            EXECUTE FUNCTION guard_active_assignment();
        CREATE TABLE employee_salary_history (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL,
            employee_id UUID NOT NULL,
            branch_id UUID,
            previous_salary NUMERIC(12,2) CHECK (previous_salary>=0),
            new_salary NUMERIC(12,2) NOT NULL CHECK (new_salary>=0 AND new_salary <> 'NaN'),
            salary_policy_id UUID,
            FOREIGN KEY (tenant_id,salary_policy_id) REFERENCES salary_policies(tenant_id,id),
            effective_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
            changed_by UUID,
            reason TEXT NOT NULL CHECK(btrim(reason)<>''),
            created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            FOREIGN KEY (tenant_id,employee_id) REFERENCES employees(tenant_id,id),
            FOREIGN KEY (tenant_id,branch_id) REFERENCES branches(tenant_id,id),
            FOREIGN KEY (tenant_id,changed_by) REFERENCES users(tenant_id,id),
            CHECK ((changed_by IS NULL AND reason='migration_baseline') OR
                (changed_by IS NOT NULL AND salary_policy_id IS NOT NULL AND previous_salary IS DISTINCT FROM new_salary))
        );
        CREATE INDEX idx_employee_salary_events ON employee_salary_history(tenant_id,employee_id,effective_at DESC);
        INSERT INTO employee_salary_history(tenant_id,employee_id,branch_id,new_salary,reason)
        SELECT tenant_id,id,branch_id,salary,'migration_baseline' FROM employees;
        CREATE TRIGGER preserve_salary_history BEFORE UPDATE OR DELETE ON employee_salary_history
            FOR EACH ROW EXECUTE FUNCTION preserve_employee_history();
        CREATE TABLE employee_designation_history (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL,
            employee_id UUID NOT NULL,
            branch_id UUID,
            previous_designation_id UUID,
            new_designation_id UUID,
            FOREIGN KEY (tenant_id,previous_designation_id) REFERENCES employee_designations(tenant_id,id),
            FOREIGN KEY (tenant_id,new_designation_id) REFERENCES employee_designations(tenant_id,id),
            effective_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
            changed_by UUID,
            reason TEXT NOT NULL CHECK(btrim(reason)<>''),
            created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            FOREIGN KEY (tenant_id,employee_id) REFERENCES employees(tenant_id,id),
            FOREIGN KEY (tenant_id,branch_id) REFERENCES branches(tenant_id,id),
            FOREIGN KEY (tenant_id,changed_by) REFERENCES users(tenant_id,id),
            CHECK ((changed_by IS NULL AND reason='migration_baseline') OR
                (changed_by IS NOT NULL AND new_designation_id IS NOT NULL AND previous_designation_id IS DISTINCT FROM new_designation_id))
        );
        CREATE INDEX idx_employee_designation_events ON employee_designation_history(tenant_id,employee_id,effective_at DESC);
        INSERT INTO employee_designation_history(tenant_id,employee_id,branch_id,new_designation_id,reason)
        SELECT tenant_id,id,branch_id,designation_id,'migration_baseline' FROM employees;
        CREATE TRIGGER preserve_designation_history BEFORE UPDATE OR DELETE ON employee_designation_history
            FOR EACH ROW EXECUTE FUNCTION preserve_employee_history();
        INSERT INTO permissions(code,description) VALUES
            ${[...common,...owner].map(action => `('employee:${action}','Employee ${action}')`).join(", ")};
        INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE p.code IN (${codes})
        AND (r.name='OWNER' OR (r.name='MANAGER' AND p.code NOT IN ('employee:rehire','employee:resolve-designation')));
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
        DELETE FROM permissions WHERE code IN (${codes});
        DROP TRIGGER protect_active_branch ON branches;
        DROP TRIGGER protect_active_designation ON employee_designations;
        DROP FUNCTION guard_active_assignment();
        DROP TABLE employee_salary_history,employee_designation_history;
        ALTER TABLE salary_policies DROP CONSTRAINT uq_employee_salary_policy;
    `);
};
