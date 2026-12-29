export const up = pgm => pgm.sql(`
    INSERT INTO role_permissions(role_id,permission_id)
    SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
    WHERE r.name IN ('OWNER','DATA_OPERATOR') AND p.code='sale:view';
`);

export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions rp USING roles r,permissions p
    WHERE rp.role_id=r.id AND rp.permission_id=p.id
      AND r.name IN ('OWNER','DATA_OPERATOR') AND p.code='sale:view';
`);
