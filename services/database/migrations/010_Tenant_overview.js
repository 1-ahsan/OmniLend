
exports.up = (pgm) => {
    pgm.sql(`
        -- Add soft delete column to tenants
        ALTER TABLE tenants
        ADD COLUMN deleted_at TIMESTAMP;

        -- Add new tenant overview permission
        INSERT INTO permissions (code, description)
        VALUES (
            'tenant:overview',
            'View tenant overview'
        );

        -- Assign permission to SUPER_ADMIN
        INSERT INTO role_permissions (role_id, permission_id)
        SELECT r.id, p.id
        FROM roles r
        CROSS JOIN permissions p
        WHERE r.name = 'SUPER_ADMIN'
        AND p.code = 'tenant:overview';
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        DELETE FROM role_permissions
        WHERE permission_id IN (
            SELECT id FROM permissions
            WHERE code = 'tenant:overview'
        );

        DELETE FROM permissions
        WHERE code = 'tenant:overview';

        ALTER TABLE users
        DROP COLUMN IF EXISTS deleted_at;
    `);
};
