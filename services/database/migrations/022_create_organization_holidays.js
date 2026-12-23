export const up = pgm => {
    pgm.sql(`
        CREATE TABLE organization_holidays (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL REFERENCES tenants(id),
            holiday_date DATE NOT NULL,
            name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
            description VARCHAR(500),
            created_by UUID NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            cancelled_by UUID,
            cancelled_at TIMESTAMPTZ,
            cancellation_reason VARCHAR(500),
            FOREIGN KEY (tenant_id,created_by) REFERENCES users(tenant_id,id),
            FOREIGN KEY (tenant_id,cancelled_by) REFERENCES users(tenant_id,id),
            CHECK ((cancelled_at IS NULL AND cancelled_by IS NULL AND cancellation_reason IS NULL)
                OR (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancellation_reason IS NOT NULL
                    AND btrim(cancellation_reason) <> '' AND cancelled_at >= created_at))
        );
        CREATE UNIQUE INDEX uq_active_holiday ON organization_holidays(tenant_id,holiday_date)
            WHERE cancelled_at IS NULL;
        CREATE INDEX idx_holiday_calendar ON organization_holidays(tenant_id,holiday_date,id);

        INSERT INTO permissions(code,description) VALUES
            ('holiday:view','View operational holiday information'),
            ('holiday:manage','Manage organization holiday settings');
        INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE (r.name='OWNER' AND p.code IN ('holiday:manage','holiday:view'))
           OR (r.name IN ('MANAGER','DATA_OPERATOR') AND p.code='holiday:view');
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN
            (SELECT id FROM permissions WHERE code IN ('holiday:manage','holiday:view'));
        DELETE FROM permissions WHERE code IN ('holiday:manage','holiday:view');
        DROP TABLE organization_holidays;
    `);
};
