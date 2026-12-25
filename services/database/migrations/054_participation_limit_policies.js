const permissions = "'participation-limit:view','participation-limit:manage'";

export const up = pgm => pgm.sql(`
    CREATE TYPE participation_scope AS RANGE (subtype = uuid);
    CREATE TABLE participation_limit_policies (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL REFERENCES tenants(id),
        max_customer_participation integer CHECK (max_customer_participation >= 0),
        max_guarantor_participation integer CHECK (max_guarantor_participation >= 0),
        max_combined_participation integer CHECK (max_combined_participation >= 0),
        effective_from timestamptz NOT NULL,
        effective_to timestamptz,
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        FOREIGN KEY (tenant_id,created_by) REFERENCES users(tenant_id,id),
        CHECK (effective_to IS NULL OR effective_to > effective_from),
        EXCLUDE USING gist (
            participation_scope(tenant_id,tenant_id,'[]') WITH &&,
            tstzrange(effective_from,effective_to,'[)') WITH &&
        )
    );
    CREATE INDEX participation_versions ON participation_limit_policies(tenant_id,effective_from DESC);
    INSERT INTO permissions(code,description) VALUES
        ('participation-limit:view','View tenant participation policies'),
        ('participation-limit:manage','Publish tenant participation policies');
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE r.name='OWNER' AND p.code IN (${permissions});
`);

export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${permissions}));
    DELETE FROM permissions WHERE code IN (${permissions});
    DROP TABLE participation_limit_policies;
    DROP TYPE participation_scope;
`);
