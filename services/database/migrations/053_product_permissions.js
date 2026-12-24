const codes = "'product:view', 'product:create', 'product:update', 'product:delete'";

export const up = pgm => pgm.sql(`
    INSERT INTO permissions (code, description) VALUES
        ('product:view', 'View products'),
        ('product:create', 'Create products'),
        ('product:update', 'Update products'),
        ('product:delete', 'Delete products');

    INSERT INTO role_permissions (role_id, permission_id)
    SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
    WHERE p.code IN (${codes}) AND (
        r.name IN ('OWNER', 'MANAGER')
        OR (r.name = 'DATA_OPERATOR' AND p.code IN ('product:view', 'product:create'))
    );
`);

export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN
        (SELECT id FROM permissions WHERE code IN (${codes}));
    DELETE FROM permissions WHERE code IN (${codes});
`);
