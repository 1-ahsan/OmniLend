const codes = "'purchase:view','purchase:create','purchase:update','purchase:approve','purchase:reject','purchase:correct'";
export const up = pgm => pgm.sql(`
    INSERT INTO permissions(code,description) SELECT code,replace(code,':',' ') FROM unnest(ARRAY[${codes}]) code;
    INSERT INTO role_permissions(role_id,permission_id)
    SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE p.code IN (${codes})
        AND (r.name='MANAGER' OR (r.name='OWNER' AND p.code IN ('purchase:view','purchase:correct'))
        OR (r.name='DATA_OPERATOR' AND p.code IN ('purchase:view','purchase:create','purchase:update')));
`);
export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
    DELETE FROM permissions WHERE code IN (${codes});
`);
