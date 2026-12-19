const actions = ["create", "view", "update", "delete", "approve", "reject"];
const codes = actions.map(action => `'installment-plan:${action}'`).join(", ");

export const up = pgm => {
    pgm.sql(`
        INSERT INTO permissions (code, description)
        VALUES ${actions.map(action => `('installment-plan:${action}', '${action} installment plans')`).join(", ")};

        INSERT INTO role_permissions (role_id, permission_id)
        SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
        WHERE p.code IN (${codes})
          AND (r.name IN ('OWNER', 'MANAGER')
            OR (r.name = 'DATA_OPERATOR' AND p.code NOT IN
                ('installment-plan:approve', 'installment-plan:reject')));
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN
            (SELECT id FROM permissions WHERE code IN (${codes}));
        DELETE FROM permissions WHERE code IN (${codes});
    `);
};
