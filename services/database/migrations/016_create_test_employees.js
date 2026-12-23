// Development fixtures only. Use the first active branch unless both IDs are specified.
const accounts = [
    {
        name: "emp",
        email: "emp@email.com",
        employeeId: "f905c1f5-390c-414f-b567-fb149e2c2398",
        userId: "3b53103f-f168-41da-a6b2-282c122bc10f",
        role: "manager",
        permissionRole: "MANAGER",
        accountType: "tenant_manager",
        passwordHash: "$2b$12$DBr78x.UPghpHmbJS79OQOoxdgIuoqmZEGYqDkc9qhQaUe8irdPF."
    },
    {
        name: "op",
        email: "op@email.com",
        employeeId: "f5f50b29-cc9f-4877-979f-978c85062dba",
        userId: "8bcc834e-0483-4ffb-ab28-75e6cf54c30f",
        role: "operator",
        permissionRole: "DATA_OPERATOR",
        accountType: "tenant_user",
        passwordHash: "$2b$12$C7uMx5CqbyorjAtdmV7L0.vd15g0Wg1u0755HHqeFBmd4rKOWr1.e"
    }
];

const fixtureRoleId = "7d4756e9-b693-4738-86dc-0036c39a1ccb";

export const up = pgm => {
    if (process.env.NODE_ENV !== "development") return;

    const { TEST_TENANT_ID: tenantId, TEST_BRANCH_ID: branchId } = process.env;
    const explicitBranch = tenantId || branchId;

    const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    if (explicitBranch && (!uuid.test(tenantId) || !uuid.test(branchId))) {
        throw new Error("Set valid TEST_TENANT_ID and TEST_BRANCH_ID together.");
    }

    pgm.sql(`
        DO $fixture$
        DECLARE
            selected_branch branches%ROWTYPE;
        BEGIN
            SELECT * INTO selected_branch FROM branches
            WHERE status = 'active' AND deleted_at IS NULL
              ${explicitBranch ? `AND tenant_id = '${tenantId}' AND id = '${branchId}'` : ""}
            ORDER BY created_at, id
            LIMIT 1
            FOR SHARE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'No matching active branch for test accounts';
            END IF;

            INSERT INTO roles (id, name, description)
            VALUES ('${fixtureRoleId}', 'DATA_OPERATOR', 'Branch data operator')
            ON CONFLICT (name) DO NOTHING;

            INSERT INTO role_permissions (role_id, permission_id)
            SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
            WHERE r.id = '${fixtureRoleId}' AND r.name = 'DATA_OPERATOR'
              AND p.code IN ('installment-plan:create', 'installment-plan:view',
                             'installment-plan:update', 'installment-plan:delete')
            ON CONFLICT DO NOTHING;

            IF (SELECT count(*) FROM roles WHERE name IN ('MANAGER', 'DATA_OPERATOR')) <> 2 THEN
                RAISE EXCEPTION 'Test account roles are missing';
            END IF;
            ${accounts.map(account => `
            INSERT INTO employees (id, tenant_id, branch_id, name, email, role)
            VALUES ('${account.employeeId}', selected_branch.tenant_id, selected_branch.id,
                    '${account.name}', '${account.email}', '${account.role}');

            INSERT INTO users (id, tenant_id, employee_id, email, password_hash, account_type, role_id)
            SELECT '${account.userId}', selected_branch.tenant_id, '${account.employeeId}', '${account.email}',
                   '${account.passwordHash}', '${account.accountType}', id
            FROM roles WHERE name = '${account.permissionRole}';
            `).join("\n")}
        END
        $fixture$;
    `);
};

export const down = pgm => {
    for (const account of accounts) {
        pgm.sql(`
            DELETE FROM users
            WHERE id = '${account.userId}' AND employee_id = '${account.employeeId}'
              AND email = '${account.email}';

            DELETE FROM employees
            WHERE id = '${account.employeeId}' AND email = '${account.email}';
        `);
    }
    pgm.sql(`
        DELETE FROM role_permissions WHERE role_id = '${fixtureRoleId}'
          AND NOT EXISTS (SELECT 1 FROM users WHERE role_id = '${fixtureRoleId}');
        DELETE FROM roles WHERE id = '${fixtureRoleId}' AND name = 'DATA_OPERATOR'
          AND NOT EXISTS (SELECT 1 FROM users WHERE role_id = '${fixtureRoleId}');
    `);
};
