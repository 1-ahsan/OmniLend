const validation = reset => `
    CREATE OR REPLACE FUNCTION validate_attendance_version() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=NEW.timezone)
            OR NEW.timezone !~ '^(UTC|[A-Za-z_]+/[A-Za-z0-9_+/-]+)$' THEN
            RAISE EXCEPTION 'Invalid timezone' USING ERRCODE='23514';
        END IF;
        ${reset ? `
        IF TG_OP='UPDATE' AND OLD.reset_mode IS NULL AND OLD.cancelled_at IS NULL
            AND (NEW.reset_mode IS NOT NULL OR NEW.cancelled_at IS NOT NULL)
            AND NEW.original_effective_to IS NOT DISTINCT FROM OLD.effective_to
            AND (OLD.effective_to IS NULL OR NEW.effective_to <= OLD.effective_to)
            AND (to_jsonb(NEW)-ARRAY['effective_to','original_effective_to','reset_mode','cancelled_at'])
              = (to_jsonb(OLD)-ARRAY['effective_to','original_effective_to','reset_mode','cancelled_at']) THEN
            RETURN NEW;
        END IF;
        IF NEW.cancelled_at IS NOT NULL OR NEW.reset_mode IS NOT NULL OR NEW.original_effective_to IS NOT NULL THEN
            RAISE EXCEPTION 'Invalid attendance transition' USING ERRCODE='23514';
        END IF;` : ""}
        IF TG_OP='UPDATE' AND (OLD.effective_to IS NOT NULL OR
            (to_jsonb(NEW)-'effective_to') <> (to_jsonb(OLD)-'effective_to')) THEN
            RAISE EXCEPTION 'Published version is immutable' USING ERRCODE='23514';
        END IF;
        RETURN NEW;
    END $$;
`;

export const up = pgm => pgm.sql(`
    DO $$ DECLARE date_check name;
    BEGIN
        SELECT conname INTO STRICT date_check FROM pg_constraint
        WHERE conrelid='attendance_policies'::regclass AND contype='c'
          AND pg_get_constraintdef(oid) LIKE '%effective_to%effective_from%';
        EXECUTE format('ALTER TABLE attendance_policies DROP CONSTRAINT %I', date_check);
    END $$;
    ALTER TABLE attendance_policies
        ADD COLUMN cancelled_at timestamptz,
        ADD COLUMN original_effective_to date,
        ADD COLUMN reset_mode text CHECK (reset_mode IN ('preserve','cancel')),
        ADD CONSTRAINT attendance_version_dates CHECK (
            (cancelled_at IS NULL AND (effective_to IS NULL OR effective_to > effective_from)
                AND (reset_mode IS NULL OR effective_to IS NOT NULL))
            OR (cancelled_at IS NOT NULL AND reset_mode IS NULL AND effective_to IS NOT NULL
                AND effective_to=effective_from AND cancelled_at < (effective_from::timestamp AT TIME ZONE timezone))
        );
    ${validation(true)}
`);

export const down = pgm => pgm.sql(`
    DO $$ BEGIN
        IF EXISTS (SELECT FROM attendance_policies WHERE cancelled_at IS NOT NULL OR reset_mode IS NOT NULL)
        THEN RAISE EXCEPTION 'Cannot discard attendance reset history'; END IF;
    END $$;
    ${validation(false)}
    ALTER TABLE attendance_policies DROP CONSTRAINT attendance_version_dates,
        DROP COLUMN reset_mode, DROP COLUMN cancelled_at, DROP COLUMN original_effective_to,
        ADD CHECK (effective_to IS NULL OR effective_to > effective_from);
`);
