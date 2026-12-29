const codes = "'cash_handover:initiate','cash_handover:cancel','cash_handover:decide','cash_handover:view'";

export const up = pgm => pgm.sql(`
    CREATE TABLE cash_handovers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        branch_id uuid NOT NULL,
        operator_id uuid NOT NULL,
        manager_id uuid NOT NULL CHECK (manager_id<>operator_id),
        request_key uuid NOT NULL,
        amount numeric(14,2) NOT NULL CHECK (amount>0 AND amount<'NaN'::numeric),
        counted_amount numeric(14,2) CHECK (counted_amount>=0 AND counted_amount<'NaN'::numeric),
        status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected','cancelled')),
        initiated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        decided_at timestamptz,
        UNIQUE(tenant_id,operator_id,request_key),
        FOREIGN KEY (tenant_id,branch_id) REFERENCES branches(tenant_id,id) ON DELETE RESTRICT,
        FOREIGN KEY (tenant_id,operator_id) REFERENCES employees(tenant_id,id) ON DELETE RESTRICT,
        FOREIGN KEY (tenant_id,manager_id) REFERENCES employees(tenant_id,id) ON DELETE RESTRICT,
        CHECK ((status='pending')=(decided_at IS NULL)),
        CHECK (decided_at>=initiated_at),
        CHECK ((status IN ('confirmed','rejected'))=(counted_amount IS NOT NULL)),
        CHECK (counted_amount IS NULL OR (status='confirmed')=(amount=counted_amount))
    );
    CREATE INDEX handover_operator ON cash_handovers(tenant_id,branch_id,operator_id,status);
    CREATE INDEX handover_manager ON cash_handovers(tenant_id,branch_id,manager_id,status);
    CREATE INDEX handover_history ON cash_handovers(tenant_id,initiated_at DESC,id DESC);

    -- Shared by receipt posting, reservations, decisions and future reversal writers.
    CREATE FUNCTION lock_cash_operator(t uuid, employee uuid) RETURNS void LANGUAGE sql VOLATILE AS $$
        SELECT pg_advisory_xact_lock(hashtextextended('collections:' || t::text || ':' || employee::text,0))
    $$;

    CREATE FUNCTION operator_cash(t uuid,b uuid,employee uuid)
        RETURNS TABLE(custody numeric,reserved numeric,available numeric) LANGUAGE sql STABLE AS $$
        WITH receipts AS (
            SELECT coalesce(sum(p.amount),0.00) received
            FROM payments p JOIN sales s ON (s.tenant_id,s.id)=(p.tenant_id,p.sale_id)
            WHERE p.tenant_id=t AND s.branch_id=b AND p.received_by=employee
                AND p.status='confirmed' AND p.payment_method='cash'
        ), transfers AS (
            SELECT coalesce(sum(amount) FILTER (WHERE status='confirmed'),0.00) sent,
                   coalesce(sum(amount) FILTER (WHERE status='pending'),0.00) held
            FROM cash_handovers WHERE tenant_id=t AND branch_id=b AND operator_id=employee
        )
        SELECT received-sent, held, received-sent-held FROM receipts CROSS JOIN transfers
    $$;

    CREATE FUNCTION guard_handover() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF TG_OP='DELETE' OR (TG_OP='INSERT' AND NEW.status<>'pending')
            OR (TG_OP='UPDATE' AND (OLD.status<>'pending' OR NEW.status='pending'
                OR (to_jsonb(NEW)-ARRAY['status','counted_amount','decided_at'])
                    <> (to_jsonb(OLD)-ARRAY['status','counted_amount','decided_at']))) THEN
            RAISE EXCEPTION 'Invalid handover transition' USING ERRCODE='23514';
        END IF;
        IF TG_OP='INSERT' AND (
            NOT EXISTS (SELECT FROM employees WHERE tenant_id=NEW.tenant_id AND branch_id=NEW.branch_id
                AND id=NEW.operator_id AND role='operator' AND employment_status='active')
            OR NOT EXISTS (SELECT FROM employees WHERE tenant_id=NEW.tenant_id AND branch_id=NEW.branch_id
                AND id=NEW.manager_id AND role='manager' AND employment_status='active')) THEN
            RAISE EXCEPTION 'Invalid cash participants' USING ERRCODE='23514';
        END IF;
        PERFORM lock_cash_operator(NEW.tenant_id,NEW.operator_id);
        RETURN NEW;
    END $$;
    CREATE TRIGGER handover_state BEFORE INSERT OR UPDATE OR DELETE ON cash_handovers
        FOR EACH ROW EXECUTE FUNCTION guard_handover();

    CREATE FUNCTION check_cash_available() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE b uuid; employee uuid;
    BEGIN
        IF TG_TABLE_NAME='payments' THEN
            employee := NEW.received_by;
            PERFORM lock_cash_operator(NEW.tenant_id,employee);
            SELECT branch_id INTO STRICT b FROM sales WHERE tenant_id=NEW.tenant_id AND id=NEW.sale_id;
        ELSE
            employee := NEW.operator_id;
            b := NEW.branch_id;
        END IF;
        IF (SELECT available FROM operator_cash(NEW.tenant_id,b,employee)) < 0 THEN
            RAISE EXCEPTION 'Insufficient unreserved cash' USING ERRCODE='23514', CONSTRAINT='cash_available';
        END IF;
        RETURN NULL;
    END $$;
    CREATE TRIGGER handover_available AFTER INSERT OR UPDATE ON cash_handovers
        FOR EACH ROW EXECUTE FUNCTION check_cash_available();
    CREATE TRIGGER reversal_available AFTER UPDATE ON payments
        FOR EACH ROW WHEN (NEW.status='reversed') EXECUTE FUNCTION check_cash_available();

    INSERT INTO permissions(code,description) VALUES
        ('cash_handover:initiate','Reserve own cash for a branch manager'),
        ('cash_handover:cancel','Cancel own pending cash handover'),
        ('cash_handover:decide','Count cash for an assigned branch handover'),
        ('cash_handover:view','Read scoped handovers, custody and receipts');
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE
            (r.name='DATA_OPERATOR' AND p.code IN ('cash_handover:initiate','cash_handover:cancel'))
            OR (r.name='MANAGER' AND p.code='cash_handover:decide')
            OR (r.name IN ('OWNER','MANAGER','DATA_OPERATOR') AND p.code='cash_handover:view');
`);

export const down = pgm => pgm.sql(`
    LOCK TABLE cash_handovers IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
        IF EXISTS (SELECT FROM cash_handovers) THEN RAISE EXCEPTION 'Cannot discard handover history'; END IF;
    END $$;
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
    DELETE FROM permissions WHERE code IN (${codes});
    DROP TRIGGER reversal_available ON payments;
    DROP TABLE cash_handovers;
    DROP FUNCTION guard_handover(), check_cash_available();
    DROP FUNCTION operator_cash(uuid,uuid,uuid), lock_cash_operator(uuid,uuid);
`);
