export const up = pgm => pgm.sql(`
    CREATE TABLE subscription_payments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
        actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        amount numeric(12,2) NOT NULL CHECK (amount > 0 AND amount <> 'NaN'::numeric),
        payment_date date NOT NULL CHECK (isfinite(payment_date)),
        previous_due_date date CHECK (isfinite(previous_due_date)),
        new_due_date date NOT NULL CHECK (isfinite(new_due_date) AND
            (previous_due_date IS NULL OR new_due_date > previous_due_date)),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        idempotency_key varchar(100) COLLATE "C" CHECK (idempotency_key ~ '^[!-~]{1,100}$'),
        request_hash text,
        response_data jsonb,
        CHECK ((idempotency_key IS NULL AND request_hash IS NULL AND response_data IS NULL)
            OR (idempotency_key IS NOT NULL AND request_hash IS NOT NULL AND response_data IS NOT NULL
                AND jsonb_typeof(response_data) = 'object')),
        UNIQUE (tenant_id, idempotency_key)
    );

    CREATE FUNCTION protect_subscription_payments() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        RAISE EXCEPTION 'Subscription payments are append-only' USING ERRCODE = '55000';
    END $$;
    CREATE TRIGGER subscription_payments_immutable
        BEFORE UPDATE OR DELETE OR TRUNCATE ON subscription_payments
        FOR EACH STATEMENT EXECUTE FUNCTION protect_subscription_payments();
`);

export const down = pgm => pgm.sql(`
    LOCK TABLE subscription_payments IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
        IF EXISTS (SELECT FROM subscription_payments) THEN
            RAISE EXCEPTION 'Cannot discard subscription payment history';
        END IF;
    END $$;
    DROP TABLE subscription_payments;
    DROP FUNCTION protect_subscription_payments();
`);
