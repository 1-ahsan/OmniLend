const grants = "'sale:approve','sale:view','sale:cancel'";

export const up = pgm => pgm.sql(`
ALTER TABLE sales
    ADD source_draft_id uuid, ADD source_version integer, ADD sale_mode text,
    ADD repayment_months integer, ADD down_payment_due numeric(14,2), ADD policy_snapshot jsonb,
    ADD cancelled_by uuid, ADD cancelled_at timestamptz, ADD cancellation_reason text,
    ADD UNIQUE(tenant_id,source_draft_id),
    ADD FOREIGN KEY(tenant_id,cancelled_by) REFERENCES users(tenant_id,id),
    ADD CHECK (source_draft_id IS NULL OR (
        source_version>0 AND manager_id IS NOT NULL AND total_amount>0 AND total_amount<'NaN'::numeric
        AND down_payment_due BETWEEN 0 AND total_amount
        AND jsonb_typeof(policy_snapshot)='object'
        AND policy_snapshot ?& ARRAY['approval','pricing','duration','participation']
        AND (sale_mode='cash' AND repayment_months IS NULL AND down_payment_due=total_amount
            OR sale_mode='installment' AND repayment_months>0)
        AND (status IN ('approved','completed') AND num_nonnulls(cancelled_by,cancelled_at,cancellation_reason)=0
            OR status='cancelled' AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL
                AND length(btrim(cancellation_reason)) BETWEEN 1 AND 500)
    ) IS TRUE);

CREATE FUNCTION protect_sale_terms() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' THEN
        IF NEW.source_draft_id IS NULL THEN RETURN NEW; END IF;
        IF NEW.status='approved' AND EXISTS (
            SELECT FROM sale_drafts WHERE tenant_id=NEW.tenant_id AND id=NEW.source_draft_id
                AND version=NEW.source_version AND branch_id=NEW.branch_id
        ) THEN RETURN NEW; END IF;
    ELSIF OLD.source_draft_id IS NULL AND (TG_OP='DELETE' OR NEW.source_draft_id IS NULL) THEN
        IF TG_OP='DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
    ELSIF TG_OP='UPDATE' AND
        (to_jsonb(OLD)-ARRAY['status','cancelled_by','cancelled_at','cancellation_reason']) =
        (to_jsonb(NEW)-ARRAY['status','cancelled_by','cancelled_at','cancellation_reason'])
        AND (OLD.status='approved' AND NEW.status IN ('completed','cancelled')
            OR OLD.status='completed' AND NEW.status='approved') THEN RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Protected sale history' USING ERRCODE='23514';
END $$;
CREATE TRIGGER protect_sale_terms BEFORE INSERT OR UPDATE OR DELETE ON sales
    FOR EACH ROW EXECUTE FUNCTION protect_sale_terms();

INSERT INTO permissions(code,description) VALUES ('sale:approve','Approve branch sale drafts'),
    ('sale:view','View branch sales'),('sale:cancel','Cancel branch sales');
INSERT INTO role_permissions(role_id,permission_id)
    SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.name='MANAGER' AND p.code IN (${grants});
`);

export const down = pgm => pgm.sql(`
DO $$ BEGIN
    IF EXISTS(SELECT FROM sales WHERE source_draft_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Preserve sale approval history';
    END IF;
END $$;
DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${grants}));
DELETE FROM permissions WHERE code IN (${grants});
DROP TRIGGER protect_sale_terms ON sales;
DROP FUNCTION protect_sale_terms();
ALTER TABLE sales DROP source_draft_id, DROP source_version, DROP sale_mode, DROP repayment_months,
    DROP down_payment_due, DROP policy_snapshot, DROP cancelled_by, DROP cancelled_at, DROP cancellation_reason;
`);
