export const up = pgm => pgm.sql(`
    ALTER TABLE employee_salary_history ADD CONSTRAINT salary_event_identity UNIQUE(tenant_id,employee_id,id);
    CREATE TABLE monthly_salary_payments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL, employee_id uuid NOT NULL, actor_id uuid NOT NULL,
        salary_history_id uuid NOT NULL, month date NOT NULL CHECK (extract(day FROM month)=1),
        base_salary numeric(12,2) NOT NULL CHECK (base_salary>=0 AND base_salary<'NaN'),
        opening_balance numeric(20,2) NOT NULL CHECK (opening_balance<=0),
        net_bonus numeric(20,2) NOT NULL CHECK (net_bonus<'NaN'),
        bonus_paid numeric(20,2) GENERATED ALWAYS AS (greatest(0,opening_balance+net_bonus)) STORED,
        closing_balance numeric(20,2) GENERATED ALWAYS AS (least(0,opening_balance+net_bonus)) STORED,
        total_paid numeric(20,2) GENERATED ALWAYS AS (base_salary+greatest(0,opening_balance+net_bonus)) STORED,
        paid_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        UNIQUE(tenant_id,employee_id,month), UNIQUE(tenant_id,employee_id,id),
        FOREIGN KEY(tenant_id,employee_id,salary_history_id) REFERENCES employee_salary_history(tenant_id,employee_id,id),
        FOREIGN KEY(tenant_id,actor_id) REFERENCES users(tenant_id,id)
    );
    CREATE TABLE salary_bonus_entries (
        tenant_id uuid NOT NULL, employee_id uuid NOT NULL, payment_id uuid NOT NULL, entry_id uuid PRIMARY KEY,
        FOREIGN KEY(tenant_id,employee_id,payment_id) REFERENCES monthly_salary_payments(tenant_id,employee_id,id),
        FOREIGN KEY(tenant_id,employee_id,entry_id) REFERENCES bonus_entries(tenant_id,employee_id,id)
    );
    CREATE TRIGGER preserve_monthly_salary BEFORE UPDATE OR DELETE ON monthly_salary_payments
        FOR EACH ROW EXECUTE FUNCTION immutable_compensation();
    CREATE TRIGGER preserve_salary_entries BEFORE UPDATE OR DELETE ON salary_bonus_entries
        FOR EACH ROW EXECUTE FUNCTION immutable_compensation();
`);

export const down = pgm => pgm.sql(`
    DO $$ BEGIN IF EXISTS (SELECT FROM monthly_salary_payments) THEN
        RAISE EXCEPTION 'Cannot discard compensation history'; END IF; END $$;
    DROP TABLE salary_bonus_entries,monthly_salary_payments;
    ALTER TABLE employee_salary_history DROP CONSTRAINT salary_event_identity;
`);
