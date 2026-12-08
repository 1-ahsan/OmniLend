
export const up = (pgm) => {
    // Remove the old constraints if they exist.
    pgm.dropConstraint("users", "chk_users_account_type", {
        ifExists: true
    });

    pgm.dropConstraint("users", "users_account_type_check", {
        ifExists: true
    });

    // Add the updated constraint.
    pgm.addConstraint("users", "chk_users_account_type", {
        check: `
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
                account_type = 'tenant_user'
                AND tenant_id IS NOT NULL
                AND employee_id IS NOT NULL
            )
        `
    });
};

export const down = (pgm) => {
    pgm.dropConstraint("users", "chk_users_account_type", {
        ifExists: true
    });

    pgm.dropConstraint("users", "users_account_type_check", {
        ifExists: true
    });

    // Restore the original constraint.
    pgm.addConstraint("users", "chk_users_account_type", {
        check: `
            (
                account_type = 'platform_admin'
                AND tenant_id IS NULL
                AND employee_id IS NULL
            )
            OR
            (
                account_type = 'tenant_user'
                AND tenant_id IS NOT NULL
                AND employee_id IS NOT NULL
            )
        `
    });
};
