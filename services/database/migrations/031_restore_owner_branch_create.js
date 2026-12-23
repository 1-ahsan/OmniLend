export const up = pgm => pgm.sql(`
    INSERT INTO role_permissions (role_id, permission_id)
    VALUES (
        (SELECT id FROM roles WHERE name = 'OWNER'),
        (SELECT id FROM permissions WHERE code = 'branch:create')
    )
    ON CONFLICT (role_id, permission_id) DO NOTHING;
`);

// Migration 004 already grants this permission. Rolling back must preserve it.
export const down = () => {};
