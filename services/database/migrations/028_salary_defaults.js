export const up = pgm => pgm.sql(`
    ALTER TABLE employee_salary_history ADD COLUMN policy_source text;
    ALTER TABLE employee_salary_history DISABLE TRIGGER preserve_salary_history;
    UPDATE employee_salary_history h SET policy_source =
        CASE WHEN p.designation_id IS NULL THEN 'tenant' ELSE 'designation' END
    FROM salary_policies p WHERE p.tenant_id=h.tenant_id AND p.id=h.salary_policy_id;
    ALTER TABLE employee_salary_history ENABLE TRIGGER preserve_salary_history;
    ALTER TABLE employee_salary_history DROP CONSTRAINT employee_salary_history_check,
        ADD CONSTRAINT salary_history_decision CHECK (
            ((changed_by IS NULL AND reason='migration_baseline') OR
             (changed_by IS NOT NULL AND previous_salary IS DISTINCT FROM new_salary))
            AND CASE WHEN salary_policy_id IS NOT NULL THEN
                policy_source IS NOT NULL AND policy_source IN ('tenant','designation')
                WHEN changed_by IS NULL THEN policy_source IS NULL
                ELSE policy_source IS NOT DISTINCT FROM 'system' END
        );

    -- A cancelled schedule occupies an empty interval in both existing GiST exclusions.
    DO $$ DECLARE date_check name;
    BEGIN
        SELECT conname INTO STRICT date_check FROM pg_constraint
        WHERE conrelid='salary_policies'::regclass AND contype='c'
          AND pg_get_constraintdef(oid) LIKE '%effective_to%effective_from%';
        EXECUTE format('ALTER TABLE salary_policies DROP CONSTRAINT %I', date_check);
    END $$;
    ALTER TABLE salary_policies
        ADD COLUMN cancelled_at timestamptz,
        ADD COLUMN original_effective_to timestamptz,
        ADD COLUMN reset_mode text CHECK (reset_mode IN ('preserve','cancel')),
        ADD CONSTRAINT salary_version_dates CHECK (
            (cancelled_at IS NULL AND (effective_to IS NULL OR effective_to > effective_from)
                AND (reset_mode IS NULL OR effective_to IS NOT NULL))
            OR (cancelled_at IS NOT NULL AND cancelled_at < effective_from
                AND effective_to IS NOT NULL AND effective_to=effective_from AND reset_mode IS NULL)
        );
`);

export const down = pgm => pgm.sql(`
    DO $$ BEGIN
        IF EXISTS (SELECT FROM employee_salary_history WHERE policy_source='system')
            OR EXISTS (SELECT FROM salary_policies WHERE cancelled_at IS NOT NULL OR reset_mode IS NOT NULL)
        THEN RAISE EXCEPTION 'Cannot roll back salary defaults with system decisions or reset history';
        END IF;
    END $$;
    ALTER TABLE salary_policies DROP CONSTRAINT salary_version_dates,
        DROP COLUMN reset_mode, DROP COLUMN original_effective_to, DROP COLUMN cancelled_at,
        ADD CHECK (effective_to IS NULL OR effective_to > effective_from);
    ALTER TABLE employee_salary_history DROP CONSTRAINT salary_history_decision, DROP COLUMN policy_source,
        ADD CONSTRAINT employee_salary_history_check CHECK (
            (changed_by IS NULL AND reason='migration_baseline') OR
            (changed_by IS NOT NULL AND salary_policy_id IS NOT NULL AND previous_salary IS DISTINCT FROM new_salary));
`);
