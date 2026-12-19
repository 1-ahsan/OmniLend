export const up = pgm => {
    pgm.sql(`
        -- Singleton UUID ranges support GiST exclusion without installing extensions.
        CREATE TYPE salary_scope AS RANGE (subtype = uuid);
        CREATE TABLE salary_policies (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
            designation_id UUID,
            min_salary NUMERIC(12,2) NOT NULL CHECK (min_salary >= 0),
            max_salary NUMERIC(12,2) NOT NULL CHECK (max_salary >= min_salary AND max_salary <> 'NaN'),
            effective_from TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            effective_to TIMESTAMPTZ,
            created_by UUID NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            FOREIGN KEY (tenant_id, designation_id) REFERENCES employee_designations(tenant_id, id),
            FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id),
            CHECK (effective_to IS NULL OR effective_to > effective_from),
            EXCLUDE USING gist (
                salary_scope(tenant_id,tenant_id,'[]') WITH &&,
                tstzrange(effective_from,effective_to,'[)') WITH &&
            ) WHERE (designation_id IS NULL),
            EXCLUDE USING gist (
                salary_scope(designation_id,designation_id,'[]') WITH &&,
                tstzrange(effective_from,effective_to,'[)') WITH &&
            ) WHERE (designation_id IS NOT NULL)
        );
        CREATE INDEX idx_salary_versions ON salary_policies
            (tenant_id, designation_id, effective_from DESC);
        
        INSERT INTO permissions(code, description) VALUES
            ('salary-policy:view','Read applicable salary-policy policies'),
            ('salary-policy:manage','Configure salary-policy policies');
        INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE (r.name = 'OWNER' AND p.code IN ('salary-policy:view','salary-policy:manage'))
           OR (r.name = 'MANAGER' AND p.code = 'salary-policy:view');
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN
            (SELECT id FROM permissions WHERE code IN ('salary-policy:view','salary-policy:manage'));
        DELETE FROM permissions WHERE code IN ('salary-policy:view','salary-policy:manage');
        
        DROP TABLE salary_policies;
        DROP TYPE salary_scope;
    `);
};
