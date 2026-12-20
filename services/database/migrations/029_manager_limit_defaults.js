export const up = pgm => pgm.sql(`
    -- A cancelled schedule occupies an empty interval in both existing GiST exclusions.
    DO $$ DECLARE date_check name;
    BEGIN
        SELECT conname INTO STRICT date_check FROM pg_constraint
        WHERE conrelid='manager_limit_policies'::regclass AND contype='c'
          AND pg_get_constraintdef(oid) LIKE '%effective_to%effective_from%';
        EXECUTE format('ALTER TABLE manager_limit_policies DROP CONSTRAINT %I', date_check);
    END $$;
    ALTER TABLE manager_limit_policies
        ADD COLUMN cancelled_at timestamptz,
        ADD COLUMN original_effective_to timestamptz,
        ADD COLUMN reset_mode text CHECK (reset_mode IN ('preserve','cancel')),
        ADD CONSTRAINT manager_limit_version_dates CHECK (
            (cancelled_at IS NULL AND (effective_to IS NULL OR effective_to > effective_from)
                AND (reset_mode IS NULL OR effective_to IS NOT NULL))
            OR (cancelled_at IS NOT NULL AND cancelled_at < effective_from
                AND effective_to IS NOT NULL AND effective_to=effective_from AND reset_mode IS NULL)
        );
`);

export const down = pgm => pgm.sql(`
    DO $$ BEGIN
        IF EXISTS (SELECT FROM manager_limit_policies WHERE cancelled_at IS NOT NULL OR reset_mode IS NOT NULL OR original_effective_to IS NOT NULL)
        THEN RAISE EXCEPTION 'Cannot roll back manager limits with reset history';
        END IF;
    END $$;
    ALTER TABLE manager_limit_policies DROP CONSTRAINT manager_limit_version_dates,
        DROP COLUMN reset_mode, DROP COLUMN original_effective_to, DROP COLUMN cancelled_at,
        ADD CHECK (effective_to IS NULL OR effective_to > effective_from);
`);
