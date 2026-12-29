const codes = "'payment:record','payment:confirm','payment:void','payment:view'";

export const up = pgm => pgm.sql(`
    INSERT INTO permissions(code,description) VALUES
        ('payment:record','Record an own cash receipt'),
        ('payment:confirm','Confirm an own recorded cash receipt'),
        ('payment:void','Void an own recorded cash receipt'),
        ('payment:view','View authorized payments, receipts and cash balances');

    INSERT INTO role_permissions(role_id,permission_id)
    SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
    WHERE p.code IN (${codes}) AND (r.name='DATA_OPERATOR'
        OR (r.name IN ('MANAGER','OWNER') AND p.code='payment:view'));
`);

export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN
        (SELECT id FROM permissions WHERE code IN (${codes}));
    DELETE FROM permissions WHERE code IN (${codes});
`);
