const codes="'cash_handover:request','cash_handover:withdraw','cash_handover:hand_over'";
export const up = pgm => pgm.sql(`
ALTER TABLE cash_handovers ADD manager_initiated boolean NOT NULL DEFAULT false,
 ADD handed_over_at timestamptz,
 ADD CHECK(handed_over_at IS NULL OR (manager_initiated AND handed_over_at>=initiated_at
 AND status<>'cancelled' AND (decided_at IS NULL OR decided_at>=handed_over_at))),
 ADD CHECK(NOT manager_initiated OR status NOT IN ('confirmed','rejected') OR handed_over_at IS NOT NULL);
CREATE UNIQUE INDEX manager_handover_request ON cash_handovers(tenant_id,manager_id,request_key)
 WHERE manager_initiated;
-- Keep 068 for every transition except the single pending acknowledgment.
DROP TRIGGER handover_state ON cash_handovers;
CREATE TRIGGER handover_state BEFORE INSERT OR DELETE ON cash_handovers FOR EACH ROW EXECUTE FUNCTION guard_handover();
CREATE TRIGGER handover_terminal BEFORE UPDATE ON cash_handovers FOR EACH ROW
 WHEN(NEW.status<>'pending') EXECUTE FUNCTION guard_handover();
CREATE FUNCTION guard_tender() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
    IF NEW.handed_over_at IS NULL THEN RETURN NEW; END IF;
 ELSIF OLD.status='pending' AND OLD.manager_initiated AND OLD.handed_over_at IS NULL
 AND NEW.handed_over_at IS NOT NULL AND (to_jsonb(NEW)-'handed_over_at')=(to_jsonb(OLD)-'handed_over_at') THEN
    PERFORM lock_cash_operator(NEW.tenant_id,NEW.operator_id);
    RETURN NEW;
 END IF;
 RAISE EXCEPTION 'Invalid cash acknowledgment' USING ERRCODE='23514';
END $$;
CREATE TRIGGER handover_tender BEFORE INSERT OR UPDATE ON cash_handovers FOR EACH ROW
 WHEN(NEW.status='pending') EXECUTE FUNCTION guard_tender();
INSERT INTO permissions(code,description) VALUES ('cash_handover:request','Request operator cash'),
 ('cash_handover:withdraw','Withdraw own cash request'),('cash_handover:hand_over','Acknowledge physical handover');
INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
 WHERE p.code IN (${codes}) AND ((r.name='MANAGER' AND p.code<>'cash_handover:hand_over')
 OR (r.name='DATA_OPERATOR' AND p.code='cash_handover:hand_over'));
`);
export const down = pgm => pgm.sql(`
DO $$ BEGIN IF EXISTS(SELECT FROM cash_handovers WHERE manager_initiated) THEN
 RAISE EXCEPTION 'Preserve manager handovers'; END IF; END $$;
DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
DELETE FROM permissions WHERE code IN (${codes});
DROP TRIGGER handover_tender ON cash_handovers;
DROP TRIGGER handover_terminal ON cash_handovers;
DROP TRIGGER handover_state ON cash_handovers;
DROP FUNCTION guard_tender();
ALTER TABLE cash_handovers DROP COLUMN manager_initiated,DROP COLUMN handed_over_at;
CREATE TRIGGER handover_state BEFORE INSERT OR UPDATE OR DELETE ON cash_handovers FOR EACH ROW EXECUTE FUNCTION guard_handover();
`);
