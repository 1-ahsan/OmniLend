export const up = pgm => {
    pgm.sql(`
        CREATE TABLE employee_transfers (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL,
            employee_id UUID NOT NULL,
            source_branch_id UUID NOT NULL,
            destination_branch_id UUID NOT NULL,
            source_designation_id UUID NOT NULL,
            destination_designation_id UUID NOT NULL,
            effective_at TIMESTAMPTZ NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            reason TEXT NOT NULL CHECK (btrim(reason)<>''),
            requested_by UUID NOT NULL,
            requested_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            processed_at TIMESTAMPTZ,
            cancelled_by UUID,
            cancelled_at TIMESTAMPTZ,
            failure_reason TEXT,
            FOREIGN KEY (tenant_id,employee_id) REFERENCES employees(tenant_id,id),
            FOREIGN KEY (tenant_id,source_branch_id) REFERENCES branches(tenant_id,id),
            FOREIGN KEY (tenant_id,destination_branch_id) REFERENCES branches(tenant_id,id),
            FOREIGN KEY (tenant_id,source_designation_id) REFERENCES employee_designations(tenant_id,id),
            FOREIGN KEY (tenant_id,destination_designation_id) REFERENCES employee_designations(tenant_id,id),
            FOREIGN KEY (tenant_id,requested_by) REFERENCES users(tenant_id,id),
            FOREIGN KEY (tenant_id,cancelled_by) REFERENCES users(tenant_id,id),
            CHECK (source_branch_id<>destination_branch_id AND effective_at>requested_at),
            CHECK ((status='pending' AND processed_at IS NULL AND cancelled_by IS NULL AND cancelled_at IS NULL AND failure_reason IS NULL)
                OR (status='cancelled' AND processed_at IS NULL AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL AND failure_reason IS NULL)
                OR (status IN ('completed','failed') AND processed_at IS NOT NULL AND cancelled_by IS NULL AND cancelled_at IS NULL
                    AND (status='failed')=(failure_reason IS NOT NULL)))
        );
        CREATE UNIQUE INDEX uq_employee_transfer_pending ON employee_transfers(tenant_id,employee_id) WHERE status='pending';
        CREATE INDEX idx_employee_transfers_due ON employee_transfers(effective_at,id) WHERE status='pending';
        CREATE INDEX idx_employee_transfer_history ON employee_transfers(tenant_id,employee_id,requested_at DESC);
        CREATE FUNCTION protect_employee_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP='INSERT' THEN
                IF NEW.status='pending' THEN RETURN NEW; END IF;
            ELSIF TG_OP='UPDATE' AND OLD.status='pending' AND NEW.status<>'pending' THEN
                IF (to_jsonb(NEW)-ARRAY['status','processed_at','cancelled_at','cancelled_by','failure_reason']) =
                   (to_jsonb(OLD)-ARRAY['status','processed_at','cancelled_at','cancelled_by','failure_reason'])
                   AND (NEW.status='cancelled' OR NEW.processed_at>=OLD.effective_at) THEN RETURN NEW; END IF;
            END IF;
            RAISE EXCEPTION 'Invalid transfer transition' USING ERRCODE='23514';
        END $$;
        CREATE TRIGGER protect_transfer BEFORE INSERT OR UPDATE OR DELETE ON employee_transfers
            FOR EACH ROW EXECUTE FUNCTION protect_employee_transfer();
        INSERT INTO permissions(code,description) VALUES ('employee:transfer','Manage employee transfers');
        INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.name='OWNER' AND p.code='employee:transfer';
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code='employee:transfer');
        DELETE FROM permissions WHERE code='employee:transfer';
        DROP TABLE employee_transfers;
        DROP FUNCTION protect_employee_transfer();
    `);
};
