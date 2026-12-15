
exports.up = (pgm) => {
    pgm.sql(`
        ALTER TABLE users
        DROP CONSTRAINT IF EXISTS chk_users_account_type;

        ALTER TABLE users
        ADD CONSTRAINT chk_users_account_type
        CHECK (
            (
                account_type = 'platform_admin'
                AND tenant_id IS NULL
                AND employee_id IS NULL
            )
            OR
            (
                account_type = 'tenant_owner'
                AND tenant_id IS NOT NULL
                AND employee_id IS NULL
            )
            OR
            (
                account_type = 'tenant_manager'
                AND tenant_id IS NOT NULL
            )
            OR
            (
                account_type = 'tenant_user'
                AND tenant_id IS NOT NULL
            )
            
        );
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        ALTER TABLE users
            DROP CONSTRAINT IF EXISTS chk_users_account_type;
    `);
};
