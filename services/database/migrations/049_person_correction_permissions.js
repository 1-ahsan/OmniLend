const actions = ["view","status","view_proposal","create","update","withdraw","approve","reject"];
const codes = actions.map(action => "'person_correction:"+action+"'").join(",");

export const up = pgm => pgm.sql(`
    INSERT INTO permissions(code,description)
        SELECT code,replace(code,'_',' ') FROM unnest(ARRAY[${codes}]) AS code;
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE p.code IN (${codes}) AND (
            (r.name='OWNER' AND p.code IN ('person_correction:view','person_correction:status'))
            OR (r.name='MANAGER' AND p.code NOT IN ('person_correction:create','person_correction:update','person_correction:withdraw'))
            OR (r.name='DATA_OPERATOR' AND p.code NOT IN ('person_correction:approve','person_correction:reject'))
        );
`);
export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
    DELETE FROM permissions WHERE code IN (${codes});
`);
