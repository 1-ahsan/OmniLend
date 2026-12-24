export const up = pgm => pgm.sql(`
    INSERT INTO permissions(code,description) VALUES ('inventory:view','View tenant inventory and history');
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE r.name IN ('OWNER','MANAGER','DATA_OPERATOR') AND p.code='inventory:view';
`);

export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code='inventory:view');
    DELETE FROM permissions WHERE code='inventory:view';
`);
