export const up = pgm => pgm.sql(`
    CREATE TABLE payment_allocations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        sale_id uuid NOT NULL,
        payment_id uuid NOT NULL,
        kind text NOT NULL CHECK (kind IN ('down_payment','installment')),
        installment_id uuid,
        amount numeric(14,2) NOT NULL CHECK (amount>0 AND amount<'NaN'::numeric),
        CHECK ((kind='installment')=(installment_id IS NOT NULL)),
        FOREIGN KEY (tenant_id,sale_id,payment_id) REFERENCES payments(tenant_id,sale_id,id) ON DELETE RESTRICT,
        FOREIGN KEY (sale_id,installment_id) REFERENCES sale_installments(sale_id,id) ON DELETE RESTRICT,
        UNIQUE(payment_id,installment_id)
    );
    CREATE UNIQUE INDEX payment_down_once ON payment_allocations(payment_id) WHERE kind='down_payment';
    CREATE INDEX payment_target ON payment_allocations(tenant_id,sale_id,installment_id);

    CREATE FUNCTION guard_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF TG_OP='INSERT' THEN
            PERFORM FROM payments WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.sale_id
                AND id=NEW.payment_id AND status='recorded' FOR UPDATE;
            IF FOUND THEN RETURN NEW; END IF;
        END IF;
        RAISE EXCEPTION 'Allocation requires an open receipt' USING ERRCODE='23514';
    END $$;
    CREATE TRIGGER allocation_insert_only BEFORE INSERT OR UPDATE OR DELETE ON payment_allocations
        FOR EACH ROW EXECUTE FUNCTION guard_allocation();

    -- Splits are staged before the status change, but may never remain staged at commit.
    CREATE FUNCTION require_posting() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF NOT EXISTS (SELECT FROM payments WHERE id=NEW.payment_id AND status='confirmed') THEN
            RAISE EXCEPTION 'Unposted allocation' USING ERRCODE='23514';
        END IF;
        RETURN NULL;
    END $$;
    CREATE CONSTRAINT TRIGGER allocation_posted AFTER INSERT ON payment_allocations
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_posting();

    CREATE FUNCTION reconcile_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE sale_total numeric;
    BEGIN
        SELECT total_amount INTO sale_total FROM sales
            WHERE tenant_id=NEW.tenant_id AND id=NEW.sale_id AND status='approved' FOR UPDATE;
        IF NOT FOUND OR (SELECT sum(amount) FROM payment_allocations WHERE payment_id=NEW.id)
                IS DISTINCT FROM NEW.amount
            OR EXISTS (SELECT FROM payments WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.sale_id
                AND status='legacy')
            -- The approved schedule plus the single down payment must match the original total.
            OR sale_total <> (SELECT coalesce(sum(amount),0) FROM sale_installments
                    WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.sale_id)
                + (SELECT coalesce(sum(a.amount),0) FROM payment_allocations a JOIN payments p ON p.id=a.payment_id
                    WHERE a.tenant_id=NEW.tenant_id AND a.sale_id=NEW.sale_id AND a.kind='down_payment'
                    AND p.status='confirmed')
            OR (SELECT sum(amount) FROM payments WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.sale_id
                AND status='confirmed') > sale_total
            OR EXISTS (
                SELECT FROM payment_allocations a JOIN payments p ON p.id=a.payment_id
                LEFT JOIN sale_installments i ON i.sale_id=a.sale_id AND i.id=a.installment_id
                WHERE a.tenant_id=NEW.tenant_id AND a.sale_id=NEW.sale_id AND p.status='confirmed'
                GROUP BY a.installment_id,i.amount,i.status
                HAVING (a.installment_id IS NULL AND count(*)>1)
                    OR sum(a.amount)>i.amount OR i.status='cancelled'
            )
        THEN RAISE EXCEPTION 'Receipt does not reconcile' USING ERRCODE='23514'; END IF;
        RETURN NULL;
    END $$;
    CREATE TRIGGER receipt_reconciled AFTER UPDATE ON payments
        FOR EACH ROW WHEN (NEW.status='confirmed') EXECUTE FUNCTION reconcile_receipt();
`);

export const down = pgm => pgm.sql(`
    LOCK TABLE payments, payment_allocations IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
        IF EXISTS (SELECT FROM payment_allocations) THEN
            RAISE EXCEPTION 'Cannot discard allocation history';
        END IF;
    END $$;
    DROP TRIGGER receipt_reconciled ON payments;
    DROP TABLE payment_allocations;
    DROP FUNCTION guard_allocation(), require_posting(), reconcile_receipt();
`);
