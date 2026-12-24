export const up = pgm => pgm.sql(`
    INSERT INTO permissions(code,description) VALUES
        ('person_correction:prepare_sensitive','Read permanent profile for correction preparation'),
        ('person_correction:review_sensitive','Review permanent profile for pending branch correction');
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE (r.name='DATA_OPERATOR' AND p.code='person_correction:prepare_sensitive')
           OR (r.name='MANAGER' AND p.code='person_correction:review_sensitive');
`);

export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN
        (SELECT id FROM permissions WHERE code IN ('person_correction:prepare_sensitive','person_correction:review_sensitive'));
    DELETE FROM permissions WHERE code IN ('person_correction:prepare_sensitive','person_correction:review_sensitive');
`);
