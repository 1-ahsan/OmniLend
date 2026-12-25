// 048 created unnamed table checks. Identify them by their referenced columns.
export const up = pgm => pgm.sql(`
    DO $$
    DECLARE reason_check name; withdrawal_check name;
    BEGIN
        SELECT conname INTO STRICT reason_check FROM pg_constraint
        WHERE conrelid='person_correction_requests'::regclass AND contype='c'
          AND pg_get_constraintdef(oid) LIKE '%status%rejected%reason_code%';
        SELECT conname INTO STRICT withdrawal_check FROM pg_constraint
        WHERE conrelid='person_correction_requests'::regclass AND contype='c'
          AND pg_get_constraintdef(oid) LIKE '%status%withdrawn%resolved_by%requested_by%';
        EXECUTE format('ALTER TABLE person_correction_requests DROP CONSTRAINT %I, DROP CONSTRAINT %I',
            reason_check,withdrawal_check);
    END $$;
    ALTER TABLE person_correction_requests ADD CONSTRAINT correction_optional_reason
        CHECK (status='rejected' OR reason_code IS NULL);
    -- The 048 closure trigger remains a final guard after transactional withdrawals.
`);

export const down = pgm => pgm.sql(`
    ALTER TABLE person_correction_requests DROP CONSTRAINT correction_optional_reason,
        ADD CHECK ((status='rejected')=(reason_code IS NOT NULL)) NOT VALID,
        ADD CHECK (status<>'withdrawn' OR resolved_by=requested_by) NOT VALID;
`);
