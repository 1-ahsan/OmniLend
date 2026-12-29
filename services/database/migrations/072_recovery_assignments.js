export const up = pgm => pgm.sql(`
CREATE TABLE sale_recovery_assignments (
 tenant_id uuid NOT NULL, sale_id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
 recovery_agent_id uuid, assigned_by uuid, assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason text CHECK(length(trim(reason)) BETWEEN 1 AND 500),
 PRIMARY KEY(tenant_id,sale_id,revision),
 FOREIGN KEY(tenant_id,sale_id) REFERENCES sales(tenant_id,id),
 FOREIGN KEY(tenant_id,recovery_agent_id) REFERENCES employees(tenant_id,id),
 FOREIGN KEY(tenant_id,assigned_by) REFERENCES users(tenant_id,id),
 CHECK((recovery_agent_id IS NULL)=(assigned_by IS NULL)),
 CHECK(revision=1 OR reason IS NOT NULL)
);
CREATE INDEX recovery_employee ON sale_recovery_assignments(tenant_id,recovery_agent_id,sale_id);
CREATE FUNCTION guard_recovery_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE branch uuid; previous integer;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Immutable recovery history' USING ERRCODE='23514'; END IF;
 SELECT branch_id INTO branch FROM sales WHERE tenant_id=NEW.tenant_id AND id=NEW.sale_id
 AND source_draft_id IS NOT NULL AND sale_mode='installment'
 AND (status='approved' OR NEW.recovery_agent_id IS NULL) FOR UPDATE;
 SELECT coalesce(max(revision),0) INTO previous FROM sale_recovery_assignments
 WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.sale_id;
 IF branch IS NULL OR NEW.revision<>previous+1 OR
    (NEW.recovery_agent_id IS NULL AND (previous=0 OR pg_trigger_depth()<2)) THEN
    RAISE EXCEPTION 'Invalid recovery revision' USING ERRCODE='23514';
 END IF;
 IF NEW.recovery_agent_id IS NOT NULL THEN
    PERFORM 1 FROM employees e JOIN employee_designations d ON (d.tenant_id,d.id)=(e.tenant_id,e.designation_id)
    WHERE e.tenant_id=NEW.tenant_id AND e.id=NEW.recovery_agent_id AND e.branch_id=branch
    AND e.employment_status='active' AND e.role='agent' AND d.is_active AND d.is_system
    AND d.system_code='RECOVERY_AGENT' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invalid recovery agent' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER recovery_guard BEFORE INSERT OR UPDATE OR DELETE ON sale_recovery_assignments
 FOR EACH ROW EXECUTE FUNCTION guard_recovery_assignment();
CREATE TRIGGER recovery_truncate BEFORE TRUNCATE ON sale_recovery_assignments
 FOR EACH STATEMENT EXECUTE FUNCTION guard_recovery_assignment();
CREATE FUNCTION require_recovery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM sale_recovery_assignments WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.id
 AND revision=1 AND recovery_agent_id IS NOT NULL) THEN
 RAISE EXCEPTION 'Recovery agent required' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER require_recovery AFTER INSERT ON sales DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN(NEW.source_draft_id IS NOT NULL AND NEW.sale_mode='installment')
 EXECUTE FUNCTION require_recovery();
CREATE FUNCTION release_recovery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO sale_recovery_assignments(tenant_id,sale_id,revision,reason)
 SELECT a.tenant_id,a.sale_id,a.revision+1,'Employee no longer eligible'
 FROM sale_recovery_assignments a WHERE a.tenant_id=OLD.tenant_id AND a.recovery_agent_id=OLD.id
 AND NOT EXISTS(SELECT FROM sale_recovery_assignments b WHERE (b.tenant_id,b.sale_id)=(a.tenant_id,a.sale_id)
 AND b.revision>a.revision) ORDER BY a.sale_id;
 RETURN NULL;
END $$;
CREATE TRIGGER release_recovery AFTER UPDATE ON employees FOR EACH ROW
 WHEN(OLD.role='agent' AND (NEW.employment_status IS DISTINCT FROM 'active' OR NEW.role IS DISTINCT FROM OLD.role
 OR NEW.branch_id IS DISTINCT FROM OLD.branch_id OR NEW.designation_id IS DISTINCT FROM OLD.designation_id))
 EXECUTE FUNCTION release_recovery();
INSERT INTO permissions(code,description) VALUES ('sale:reassign','Change recovery assignment');
INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
 WHERE r.name='MANAGER' AND p.code='sale:reassign';
`);

export const down = pgm => pgm.sql(`
DO $$ BEGIN IF EXISTS(SELECT FROM sale_recovery_assignments) THEN RAISE EXCEPTION 'Preserve recovery history'; END IF; END $$;
DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code='sale:reassign');
DELETE FROM permissions WHERE code='sale:reassign';
DROP TRIGGER release_recovery ON employees;
DROP TRIGGER require_recovery ON sales;
DROP TABLE sale_recovery_assignments;
DROP FUNCTION release_recovery(),require_recovery(),guard_recovery_assignment();
`);
