const grants = "'commercial-pricing:view','commercial-pricing:manage','installment-duration:view','installment-duration:manage'";

// Unconstrained numeric plus explicit checks rejects excess precision instead of rounding it.
function versionTable(table, columns) {
    return `CREATE TABLE ${table} (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenants(id),
        ${columns},
        created_by uuid NOT NULL,
        effective_from timestamptz NOT NULL,
        effective_to timestamptz,
        FOREIGN KEY (tenant_id,created_by) REFERENCES users(tenant_id,id),
        CHECK (effective_to IS NULL OR effective_to > effective_from),
        EXCLUDE USING gist (
            participation_scope(tenant_id,tenant_id,'[]') WITH &&,
            tstzrange(effective_from,effective_to,'[)') WITH &&
        )
    );
    CREATE INDEX ${table}_history ON ${table}(tenant_id,effective_from DESC);`;
}

export const up = pgm => pgm.sql(`
    ${versionTable("commercial_pricing_policies", `
        cash_markup numeric NOT NULL CHECK (cash_markup BETWEEN 0 AND 9999999999.99 AND scale(cash_markup)<=2),
        installment_markup numeric NOT NULL CHECK (installment_markup BETWEEN 0 AND 9999999999.99 AND scale(installment_markup)<=2),
        down_payment numeric NOT NULL CHECK (down_payment BETWEEN 0 AND 100 AND scale(down_payment)<=2)`)}
    ${versionTable("installment_duration_policies", `
        minimum_months integer NOT NULL CHECK (minimum_months>0),
        maximum_months integer NOT NULL CHECK (maximum_months>=minimum_months)`)}
    INSERT INTO permissions(code,description) VALUES
        ('commercial-pricing:view','Read commercial pricing policies'),
        ('commercial-pricing:manage','Publish commercial pricing policies'),
        ('installment-duration:view','Read installment duration policies'),
        ('installment-duration:manage','Publish installment duration policies');
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE p.code IN (${grants})
          AND (r.name='OWNER' OR (r.name IN ('MANAGER','DATA_OPERATOR') AND p.code LIKE '%:view'));
`);

export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${grants}));
    DELETE FROM permissions WHERE code IN (${grants});
    DROP TABLE installment_duration_policies, commercial_pricing_policies;
`);
