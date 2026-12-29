const codes = "'sale-policy:view','sale-policy:manage'";

export const up = pgm => pgm.sql(`
    CREATE TABLE sale_approval_policies (
        tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
        minimum_guarantors integer NOT NULL DEFAULT 0 CHECK (minimum_guarantors >= 0),
        due_day integer NOT NULL DEFAULT 1 CHECK (due_day BETWEEN 1 AND 31)
    );
    INSERT INTO permissions(code,description) VALUES
        ('sale-policy:view','Read sale approval policy'),
        ('sale-policy:manage','Manage sale approval policy');
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE r.name='OWNER' AND p.code IN (${codes});
`);

export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
    DELETE FROM permissions WHERE code IN (${codes});
    DROP TABLE sale_approval_policies;
`);
