export const up = pgm => pgm.sql(`
    ALTER TABLE payments
        ALTER COLUMN amount TYPE numeric(14,2),
        ADD COLUMN status text NOT NULL DEFAULT 'legacy',
        ADD COLUMN request_key uuid,
        ADD COLUMN confirmed_at timestamptz,
        ADD COLUMN closed_at timestamptz,
        ADD COLUMN closed_by uuid,
        ADD COLUMN close_reason text,
        ADD CONSTRAINT payment_actor_key UNIQUE(tenant_id,received_by,request_key),
        ADD CONSTRAINT payment_sale_key UNIQUE(tenant_id,sale_id,id),
        ADD CONSTRAINT payment_closer FOREIGN KEY(tenant_id,closed_by)
            REFERENCES employees(tenant_id,id) ON DELETE RESTRICT,
        ADD CONSTRAINT payment_state CHECK (
            status IN ('legacy','recorded','confirmed','voided','reversed')
            AND ((status='legacy') = (request_key IS NULL))
            AND (status='legacy' OR (payment_method='cash' AND installment_id IS NULL
                AND amount < 'NaN'::numeric AND isfinite(payment_date)))
            AND ((status IN ('confirmed','reversed')) = (confirmed_at IS NOT NULL))
            AND (confirmed_at IS NULL OR (isfinite(confirmed_at) AND confirmed_at>=payment_date))
            AND ((status IN ('voided','reversed')) = (closed_at IS NOT NULL))
            AND ((closed_at IS NULL) = (closed_by IS NULL))
            AND ((closed_at IS NULL) = (close_reason IS NULL))
            AND (closed_at IS NULL OR (isfinite(closed_at) AND closed_at>=coalesce(confirmed_at,payment_date)
                AND close_reason ~ '[^[:space:]]'))
            AND (status<>'voided' OR closed_by=received_by)
        );
    ALTER TABLE payments ALTER COLUMN status SET DEFAULT 'recorded';
    CREATE INDEX payment_receiver_state ON payments(tenant_id,received_by,status);

    CREATE FUNCTION guard_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF TG_OP='INSERT' THEN
            IF NEW.status='recorded' THEN RETURN NEW; END IF;
        ELSIF TG_OP='UPDATE' THEN
            IF (to_jsonb(NEW)-ARRAY['status','confirmed_at','closed_at','closed_by','close_reason'])
                = (to_jsonb(OLD)-ARRAY['status','confirmed_at','closed_at','closed_by','close_reason'])
                AND ((OLD.status='recorded' AND NEW.status IN ('confirmed','voided'))
                    OR (OLD.status='confirmed' AND NEW.status='reversed'
                        AND NEW.confirmed_at=OLD.confirmed_at))
            THEN RETURN NEW; END IF;
        END IF;
        RAISE EXCEPTION 'Invalid receipt mutation' USING ERRCODE='23514';
    END $$;
    CREATE TRIGGER payment_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON payments
        FOR EACH ROW EXECUTE FUNCTION guard_receipt();
`);

export const down = pgm => pgm.sql(`
    LOCK TABLE payments IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
        IF EXISTS (SELECT FROM payments WHERE status<>'legacy') THEN
            RAISE EXCEPTION 'Cannot discard receipt history';
        END IF;
    END $$;
    DROP TRIGGER payment_lifecycle ON payments;
    DROP FUNCTION guard_receipt();
    DROP INDEX payment_receiver_state;
    ALTER TABLE payments DROP CONSTRAINT payment_state, DROP CONSTRAINT payment_actor_key,
        DROP CONSTRAINT payment_sale_key, DROP CONSTRAINT payment_closer,
        DROP COLUMN status, DROP COLUMN request_key, DROP COLUMN confirmed_at,
        DROP COLUMN closed_at, DROP COLUMN closed_by, DROP COLUMN close_reason,
        ALTER COLUMN amount TYPE numeric(12,2);
`);
