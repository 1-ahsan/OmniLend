export const up = pgm => pgm.sql(`
    CREATE FUNCTION immutable_compensation() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Immutable compensation record' USING ERRCODE='23514'; END $$;

    CREATE TABLE bonus_entries (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL, branch_id uuid NOT NULL, employee_id uuid NOT NULL,
        sale_id uuid NOT NULL, payment_id uuid, assignment_revision text,
        bonus_type text NOT NULL, policy_id uuid NOT NULL, policy_snapshot jsonb NOT NULL,
        basis numeric(14,2) NOT NULL CHECK (basis>0 AND basis<'NaN'),
        amount numeric(14,2) NOT NULL CHECK (amount<'NaN'),
        reversal_of uuid, business_day date NOT NULL, actor_id uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        UNIQUE(tenant_id,employee_id,id), UNIQUE(tenant_id,reversal_of),
        FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id),
        FOREIGN KEY(tenant_id,branch_id) REFERENCES branches(tenant_id,id),
        FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id),
        FOREIGN KEY(tenant_id,sale_id) REFERENCES sales(tenant_id,id),
        FOREIGN KEY(tenant_id,sale_id,payment_id) REFERENCES payments(tenant_id,sale_id,id),
        FOREIGN KEY(tenant_id,policy_id) REFERENCES bonus_policies(tenant_id,id),
        FOREIGN KEY(tenant_id,employee_id,reversal_of) REFERENCES bonus_entries(tenant_id,employee_id,id),
        CHECK ((bonus_type='SALES' AND payment_id IS NULL AND assignment_revision IS NULL)
            OR (bonus_type='RECOVERY' AND payment_id IS NOT NULL AND assignment_revision IS NOT NULL
                AND length(btrim(assignment_revision)) BETWEEN 1 AND 128)),
        CHECK ((reversal_of IS NULL AND amount>0) OR (reversal_of IS NOT NULL AND amount<0))
    );
    CREATE UNIQUE INDEX referral_once ON bonus_entries(tenant_id,sale_id)
        WHERE payment_id IS NULL AND reversal_of IS NULL;
    CREATE UNIQUE INDEX recovery_once ON bonus_entries(tenant_id,payment_id)
        WHERE payment_id IS NOT NULL AND reversal_of IS NULL;
    CREATE INDEX employee_bonus_days ON bonus_entries(tenant_id,employee_id,business_day);
    CREATE TRIGGER preserve_bonus_entries BEFORE UPDATE OR DELETE ON bonus_entries
        FOR EACH ROW EXECUTE FUNCTION immutable_compensation();
    CREATE FUNCTION validate_bonus_entry() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF NEW.reversal_of IS NOT NULL THEN
            IF NOT EXISTS (SELECT FROM bonus_entries b WHERE b.id=NEW.reversal_of AND b.reversal_of IS NULL
                AND b.amount=-NEW.amount AND b.basis=NEW.basis AND b.branch_id=NEW.branch_id
                AND b.sale_id=NEW.sale_id AND b.payment_id IS NOT DISTINCT FROM NEW.payment_id
                AND b.assignment_revision IS NOT DISTINCT FROM NEW.assignment_revision
                AND b.policy_id=NEW.policy_id AND b.policy_snapshot=NEW.policy_snapshot)
            THEN RAISE EXCEPTION 'Invalid compensation reversal' USING ERRCODE='23514'; END IF;
        ELSE
            SELECT jsonb_build_object('id',id,'policyKey',policy_key,'type',bonus_type,
                'method',calculation_type,'fixed',fixed_amount::text,'percentage',percentage::text,
                'from',effective_from,'to',effective_to,'rounding','HALF_UP')
            INTO NEW.policy_snapshot FROM bonus_policies WHERE tenant_id=NEW.tenant_id AND id=NEW.policy_id
                AND automatic AND bonus_type=NEW.bonus_type
                AND daterange(effective_from,effective_to,'[)') @> NEW.business_day
                AND NEW.amount=COALESCE(fixed_amount,round(NEW.basis*percentage/100,2));
            IF NOT FOUND THEN RAISE EXCEPTION 'Invalid compensation terms' USING ERRCODE='23514'; END IF;
        END IF;
        RETURN NEW;
    END $$;
    CREATE TRIGGER check_bonus_entry BEFORE INSERT ON bonus_entries
        FOR EACH ROW EXECUTE FUNCTION validate_bonus_entry();
`);

export const down = pgm => pgm.sql(`
    DO $$ BEGIN IF EXISTS (SELECT FROM bonus_entries) THEN
        RAISE EXCEPTION 'Cannot discard compensation history'; END IF; END $$;
    DROP TABLE bonus_entries;
    DROP FUNCTION validate_bonus_entry(), immutable_compensation();
`);
