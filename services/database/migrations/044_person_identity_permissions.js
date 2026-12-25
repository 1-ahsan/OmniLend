const codes = ["person:search","person:lookup","person:view","person:view_sensitive",
    "person:view_relationships","customer:view"];
const list = codes.map(code => "'" + code + "'").join(",");
export const up = pgm => pgm.sql(`
    SET LOCAL TIME ZONE 'Asia/Karachi';
    INSERT INTO permissions(code,description) VALUES
        ('person:search','Discover masked identities'),('person:lookup','Match exact identity'),
        ('person:view','Read person profile'),('person:view_sensitive','Read authorized sensitive fields'),
        ('person:view_relationships','Read established relationships'),('customer:view','Read customer profile');
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE p.code IN (${list})
        AND (r.name IN ('OWNER','MANAGER') OR (r.name='DATA_OPERATOR' AND p.code<>'person:view_sensitive'));
`);
export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${list}));
    DELETE FROM permissions WHERE code IN (${list});
`);
