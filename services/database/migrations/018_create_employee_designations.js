const systems = [
    ["BRANCH_MANAGER", "Branch Manager", true],
    ["DATA_OPERATOR", "Data Operator", true],
    ["SALES_AGENT", "Sales Agent", false],
    ["RECOVERY_AGENT", "Recovery Agent", false],
    ["SECURITY_GUARD", "Security Guard", false],
    ["SWEEPER", "Sweeper", false]
];
const actions = ["view", "create", "update", "deactivate", "reactivate"];
const codes = actions.map(action => `'designation:${action}'`).join(", ");
const values = systems.map(([code, name, login]) => `('${code}', '${name}', ${login})`).join(", ");
const reserved = [...systems.map(([code]) => code.replaceAll("_", "").toLowerCase()), "manager", "operator"]
    .map(name => `'${name}'`).join(", ");

export const up = pgm => {
    pgm.sql(`
        ALTER TABLE users ADD CONSTRAINT uq_designation_creator UNIQUE (tenant_id, id);
        CREATE TABLE employee_designations (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
            branch_id UUID,
            name VARCHAR(100) NOT NULL CHECK (name ~ '[^[:space:]]'),
            system_code VARCHAR(40),
            is_system BOOLEAN NOT NULL DEFAULT false,
            is_login_eligible BOOLEAN NOT NULL DEFAULT false,
            is_active BOOLEAN NOT NULL DEFAULT true,
            created_by UUID,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            UNIQUE (tenant_id, id),
            UNIQUE (tenant_id, system_code),
            FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id) ON DELETE RESTRICT,
            FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT,
            CHECK (
                (is_system AND branch_id IS NULL AND system_code IS NOT NULL AND is_active
                 AND (system_code, name, is_login_eligible) IN (${values}))
                OR (NOT is_system AND system_code IS NULL AND NOT is_login_eligible
                    AND created_by IS NOT NULL AND
                    regexp_replace(lower(normalize(name, NFKC)), '[^a-z0-9]', '', 'g') NOT IN (${reserved}))
            )
        );
        CREATE UNIQUE INDEX uq_designation_tenant_name ON employee_designations
            (tenant_id, lower(btrim(regexp_replace(normalize(name, NFKC), '[[:space:]]+', ' ', 'g'))))
            WHERE branch_id IS NULL;
        CREATE UNIQUE INDEX uq_designation_branch_name ON employee_designations
            (tenant_id, branch_id, lower(btrim(regexp_replace(normalize(name, NFKC), '[[:space:]]+', ' ', 'g'))))
            WHERE branch_id IS NOT NULL;
        CREATE INDEX idx_designation_lookup ON employee_designations(tenant_id, branch_id, is_active, name);

        CREATE FUNCTION seed_employee_designations() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            INSERT INTO employee_designations(tenant_id, system_code, name, is_login_eligible, is_system)
            SELECT NEW.id, s.code, s.name, s.login, true FROM (VALUES ${values}) s(code,name,login);
            RETURN NEW;
        END $$;
        CREATE TRIGGER seed_tenant_designations AFTER INSERT ON tenants
            FOR EACH ROW EXECUTE FUNCTION seed_employee_designations();
        INSERT INTO employee_designations(tenant_id, system_code, name, is_login_eligible, is_system)
        SELECT t.id, s.code, s.name, s.login, true FROM tenants t CROSS JOIN (VALUES ${values}) s(code,name,login);

        INSERT INTO permissions(code,description) VALUES
            ${actions.map(action => `('designation:${action}', '${action} employee designations')`).join(", ")};
        INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE r.name IN ('OWNER','MANAGER') AND p.code IN (${codes});
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
        DELETE FROM permissions WHERE code IN (${codes});
        DROP TRIGGER seed_tenant_designations ON tenants;
        DROP FUNCTION seed_employee_designations();
        DROP TABLE employee_designations;
        ALTER TABLE users DROP CONSTRAINT uq_designation_creator;
    `);
};
