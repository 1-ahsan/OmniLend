const grants = {
 OWNER:["vendor_ledger:view","vendor_payment:view","vendor_payment:history","vendor_payment:correct"],
 MANAGER:["vendor_ledger:view","vendor_payment:view","vendor_payment:history","vendor_payment:correct",
    "vendor_payment:create","vendor_payment:update","vendor_payment:approve","vendor_payment:reject","vendor_payment:allocate","vendor_ledger:outstanding"],
 DATA_OPERATOR:["vendor_ledger:outstanding","vendor_payment:view","vendor_payment:create","vendor_payment:update","vendor_payment:submit"]
};
grants.OWNER.push("vendor_ledger:outstanding");
const codes = [...new Set(Object.values(grants).flat())];
export const up = pgm => {
 for (const code of codes) pgm.sql(`INSERT INTO permissions(code,description) VALUES('${code}','${code}')`);
 for (const [role,list] of Object.entries(grants)) for (const code of list)
    pgm.sql(`INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r, permissions p WHERE r.name='${role}' AND p.code='${code}'`);
};
export const down = pgm => {
 for (const code of codes) {
    pgm.sql(`DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code='${code}')`);
    pgm.sql(`DELETE FROM permissions WHERE code='${code}'`);
 }
};
