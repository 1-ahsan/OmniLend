export const up = pgm => pgm.sql(`
ALTER TABLE sales ADD referring_employee_id uuid,
 ADD FOREIGN KEY(tenant_id,referring_employee_id) REFERENCES employees(tenant_id,id);
CREATE INDEX sale_referrer ON sales(tenant_id,referring_employee_id) WHERE referring_employee_id IS NOT NULL;
CREATE FUNCTION guard_sale_referrer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.referring_employee_id IS DISTINCT FROM OLD.referring_employee_id THEN
    RAISE EXCEPTION 'Immutable referral' USING ERRCODE='23514';
 END IF;
 IF TG_OP='INSERT' AND NEW.referring_employee_id IS NOT NULL THEN
    PERFORM 1 FROM employees WHERE tenant_id=NEW.tenant_id AND id=NEW.referring_employee_id
    AND employment_status='active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invalid referrer' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sale_referrer_guard BEFORE INSERT OR UPDATE ON sales FOR EACH ROW EXECUTE FUNCTION guard_sale_referrer();
`);
export const down = pgm => pgm.sql(`
DO $$ BEGIN IF EXISTS(SELECT FROM sales WHERE referring_employee_id IS NOT NULL) THEN
 RAISE EXCEPTION 'Preserve sale referrals'; END IF; END $$;
DROP TRIGGER sale_referrer_guard ON sales;
DROP FUNCTION guard_sale_referrer();
ALTER TABLE sales DROP COLUMN referring_employee_id;
`);
