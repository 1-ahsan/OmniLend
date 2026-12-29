export const up = pgm => pgm.sql(`
    INSERT INTO permissions(code,description) VALUES ('payment:reverse','Reverse a confirmed branch cash payment');
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE r.name='MANAGER' AND p.code='payment:reverse';

    CREATE FUNCTION require_cash_clear(t uuid,b uuid,employee uuid) RETURNS void LANGUAGE plpgsql AS $$
    BEGIN
        PERFORM lock_cash_operator(t,employee);
        IF EXISTS (SELECT FROM operator_cash(t,b,employee) WHERE custody<>0 OR reserved<>0) THEN
            RAISE EXCEPTION 'Resolve Operator cash and pending handovers first'
                USING ERRCODE='23514', CONSTRAINT='unsettled_operator_cash';
        END IF;
    END $$;

    CREATE FUNCTION guard_operator_departure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF TG_TABLE_NAME='employee_transfers' THEN
            IF EXISTS (SELECT FROM employees WHERE tenant_id=NEW.tenant_id AND id=NEW.employee_id
                       AND role='operator' FOR SHARE) THEN
                PERFORM require_cash_clear(NEW.tenant_id,NEW.source_branch_id,NEW.employee_id);
            END IF;
        ELSE
            PERFORM require_cash_clear(OLD.tenant_id,OLD.branch_id,OLD.id);
        END IF;
        RETURN NEW;
    END $$;
    CREATE TRIGGER operator_departure BEFORE UPDATE OF role,branch_id,employment_status ON employees
        FOR EACH ROW WHEN (OLD.role='operator' AND OLD.branch_id IS NOT NULL
            AND (NEW.branch_id IS DISTINCT FROM OLD.branch_id OR NEW.role<>'operator'
                OR (OLD.employment_status='active' AND NEW.employment_status<>'active')))
        EXECUTE FUNCTION guard_operator_departure();
    CREATE TRIGGER operator_schedule BEFORE INSERT ON employee_transfers
        FOR EACH ROW EXECUTE FUNCTION guard_operator_departure();

    CREATE FUNCTION guard_branch_cash() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE employee uuid;
    BEGIN
        FOR employee IN
            SELECT p.received_by FROM payments p JOIN sales s ON (s.tenant_id,s.id)=(p.tenant_id,p.sale_id)
                WHERE p.tenant_id=OLD.tenant_id AND s.branch_id=OLD.id AND p.status='confirmed'
            UNION SELECT operator_id FROM cash_handovers WHERE tenant_id=OLD.tenant_id
                AND branch_id=OLD.id AND status IN ('pending','confirmed') ORDER BY 1
        LOOP
            PERFORM require_cash_clear(OLD.tenant_id,OLD.id,employee);
        END LOOP;
        -- Historical branch checks sum raw payments, including reversals.
        IF EXISTS (SELECT FROM sales s WHERE s.tenant_id=OLD.tenant_id AND s.branch_id=OLD.id
            AND s.status IN ('approved','completed') AND s.total_amount >
                (SELECT coalesce(sum(amount),0) FROM payments p WHERE p.tenant_id=s.tenant_id
                    AND p.sale_id=s.id AND p.status='confirmed')) THEN
            RAISE EXCEPTION 'Unsettled sale' USING ERRCODE='23514', CONSTRAINT='unsettled_sale';
        END IF;
        RETURN NEW;
    END $$;
    CREATE TRIGGER branch_cash BEFORE UPDATE OF status,deleted_at ON branches FOR EACH ROW
        WHEN ((OLD.status='active' AND NEW.status<>'active') OR
              (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL))
        EXECUTE FUNCTION guard_branch_cash();

    CREATE FUNCTION guard_transfer_posting() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF NEW.status IN ('recorded','confirmed') THEN
            PERFORM lock_cash_operator(NEW.tenant_id,NEW.received_by);
            IF EXISTS (SELECT FROM employee_transfers WHERE tenant_id=NEW.tenant_id AND employee_id=NEW.received_by
                AND status='pending' AND effective_at<=clock_timestamp()) THEN
                RAISE EXCEPTION 'Operator transfer due' USING ERRCODE='23514', CONSTRAINT='operator_transfer_due';
            END IF;
        ELSIF NEW.status='reversed' AND (char_length(btrim(NEW.close_reason)) NOT BETWEEN 1 AND 500
            OR NOT EXISTS (SELECT FROM employees e JOIN sales s ON s.tenant_id=e.tenant_id AND s.branch_id=e.branch_id
                WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.sale_id AND e.id=NEW.closed_by
                  AND e.role='manager' AND e.employment_status='active')) THEN
            RAISE EXCEPTION 'Invalid reversal' USING ERRCODE='23514';
        END IF;
        RETURN NEW;
    END $$;
    CREATE TRIGGER transfer_posting BEFORE INSERT OR UPDATE OF status ON payments
        FOR EACH ROW EXECUTE FUNCTION guard_transfer_posting();
`);

export const down = pgm => pgm.sql(`
    DROP TRIGGER transfer_posting ON payments;
    DROP TRIGGER branch_cash ON branches;
    DROP TRIGGER operator_schedule ON employee_transfers;
    DROP TRIGGER operator_departure ON employees;
    DROP FUNCTION guard_transfer_posting(),guard_branch_cash(),guard_operator_departure();
    DROP FUNCTION require_cash_clear(uuid,uuid,uuid);
    DELETE FROM role_permissions WHERE permission_id=(SELECT id FROM permissions WHERE code='payment:reverse');
    DELETE FROM permissions WHERE code='payment:reverse';
`);
