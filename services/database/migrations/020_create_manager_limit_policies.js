export const up = pgm => {
    pgm.sql(`
        -- Singleton UUID ranges support GiST exclusion without installing extensions.
        CREATE TYPE manager_limit_scope AS RANGE (subtype = uuid);
        CREATE TABLE manager_limit_policies (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
            branch_id UUID,
            max_active_managers INTEGER NOT NULL CHECK (max_active_managers > 0),
            effective_from TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            effective_to TIMESTAMPTZ,
            created_by UUID NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
            FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
            FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id),
            CHECK (effective_to IS NULL OR effective_to > effective_from),
            EXCLUDE USING gist (
                manager_limit_scope(tenant_id,tenant_id,'[]') WITH &&,
                tstzrange(effective_from,effective_to,'[)') WITH &&
            ) WHERE (branch_id IS NULL),
            EXCLUDE USING gist (
                manager_limit_scope(branch_id,branch_id,'[]') WITH &&,
                tstzrange(effective_from,effective_to,'[)') WITH &&
            ) WHERE (branch_id IS NOT NULL)
        );
        CREATE INDEX idx_manager_limit_versions ON manager_limit_policies
            (tenant_id, branch_id, effective_from DESC);
        CREATE INDEX idx_active_branch_managers ON employees(tenant_id, branch_id)
            WHERE role = 'manager' AND employment_status = 'active' AND branch_id IS NOT NULL;
        INSERT INTO permissions(code, description) VALUES
            ('manager-limit:view','Read applicable manager-limit policies'),
            ('manager-limit:manage','Configure manager-limit policies');
        INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE (r.name = 'OWNER' AND p.code IN ('manager-limit:view','manager-limit:manage'))
           OR (r.name = 'MANAGER' AND p.code = 'manager-limit:view');
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN
            (SELECT id FROM permissions WHERE code IN ('manager-limit:view','manager-limit:manage'));
        DELETE FROM permissions WHERE code IN ('manager-limit:view','manager-limit:manage');
        DROP INDEX idx_active_branch_managers;
        DROP TABLE manager_limit_policies;
        DROP TYPE manager_limit_scope;
    `);
};
