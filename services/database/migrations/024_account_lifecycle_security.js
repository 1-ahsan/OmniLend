const actions = ["manager:deactivate", "manager:reactivate", "manager:reset-password",
    "manager:invalidate-sessions", "operator:invalidate-sessions",
    "operator:deactivate", "operator:reactivate", "operator:reset-password", "operator:create"];
const codes = actions.map(code => `'${code}'`).join(", ");

export const up = pgm => {
    pgm.sql(`
        ALTER TABLE users
            ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0 CHECK (token_version >= 0),
            ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT false,
            ADD COLUMN temporary_password_expires_at TIMESTAMPTZ,
            ADD COLUMN password_changed_at TIMESTAMPTZ,
            ADD CONSTRAINT chk_temporary_expiry CHECK
                (must_change_password = (temporary_password_expires_at IS NOT NULL));

        CREATE FUNCTION revoke_changed_account() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF ROW(OLD.status,OLD.deleted_at,OLD.password_hash,OLD.role_id,OLD.account_type,
                   OLD.tenant_id,OLD.employee_id,OLD.must_change_password,OLD.temporary_password_expires_at)
               IS DISTINCT FROM
               ROW(NEW.status,NEW.deleted_at,NEW.password_hash,NEW.role_id,NEW.account_type,
                   NEW.tenant_id,NEW.employee_id,NEW.must_change_password,NEW.temporary_password_expires_at) THEN
                NEW.token_version := OLD.token_version + 1;
            ELSIF NEW.token_version < OLD.token_version THEN
                RAISE EXCEPTION 'Invalid session version' USING ERRCODE='23514';
            END IF;
            RETURN NEW;
        END $$;
        CREATE TRIGGER account_security_version BEFORE UPDATE ON users
            FOR EACH ROW EXECUTE FUNCTION revoke_changed_account();

        CREATE FUNCTION revoke_employee_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            UPDATE users SET token_version=token_version+1, updated_at=clock_timestamp()
            WHERE tenant_id=OLD.tenant_id AND employee_id=OLD.id;
            RETURN NEW;
        END $$;
        CREATE TRIGGER employee_security_version AFTER UPDATE OF branch_id,role,employment_status ON employees
            FOR EACH ROW WHEN (ROW(OLD.branch_id,OLD.role,OLD.employment_status)
            IS DISTINCT FROM ROW(NEW.branch_id,NEW.role,NEW.employment_status))
            EXECUTE FUNCTION revoke_employee_sessions();

        ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS chk_legacy_audit_tenant;
        ALTER TABLE audit_logs ALTER COLUMN tenant_id DROP NOT NULL,
            ADD CONSTRAINT chk_platform_password_audit CHECK (tenant_id IS NOT NULL OR
                (entity_type='platform_account' AND branch_id IS NULL AND action='account.password_changed'
                 AND actor_user_id IS NOT NULL AND entity_id=actor_user_id));

        INSERT INTO permissions(code,description) VALUES
            ${actions.map(code => `('${code}', 'Account lifecycle: ${code}')`).join(", ")};
        INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
        WHERE p.code IN (${codes}) AND (r.name='OWNER' OR (r.name='MANAGER' AND p.code LIKE 'operator:%'));
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
        DELETE FROM permissions WHERE code IN (${codes});
        ALTER TABLE audit_logs DROP CONSTRAINT chk_platform_password_audit;
        DO $$
        BEGIN
            IF EXISTS (SELECT FROM audit_logs WHERE tenant_id IS NULL) THEN
                -- Keep historical platform audits while requiring a tenant for new writes.
                ALTER TABLE audit_logs ADD CONSTRAINT chk_legacy_audit_tenant
                    CHECK (tenant_id IS NOT NULL) NOT VALID;
            ELSE
                ALTER TABLE audit_logs ALTER COLUMN tenant_id SET NOT NULL;
            END IF;
        END $$;
        DROP TRIGGER employee_security_version ON employees;
        DROP FUNCTION revoke_employee_sessions();
        DROP TRIGGER account_security_version ON users;
        DROP FUNCTION revoke_changed_account();
        ALTER TABLE users DROP CONSTRAINT chk_temporary_expiry, DROP COLUMN token_version,
            DROP COLUMN must_change_password, DROP COLUMN temporary_password_expires_at,
            DROP COLUMN password_changed_at;
    `);
};
