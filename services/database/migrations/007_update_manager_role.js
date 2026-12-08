
export const up = (pgm) => {
    // Allow branch_id to be NULL.
    pgm.alterColumn("employees", "branch_id", {
        notNull: false
    });

    // Managers can have NULL branch_id.
    // All other employee roles must have a branch_id.
    pgm.addConstraint(
        "employees",
        "chk_employee_branch_assignment",
        {
            check: `
                (
                    role = 'manager'
                    OR branch_id IS NOT NULL
                )
            `
        }
    );
};

export const down = (pgm) => {
    // Remove the conditional branch assignment constraint.
    pgm.dropConstraint(
        "employees",
        "chk_employee_branch_assignment"
    );

    // Restore branch_id NOT NULL.
    pgm.alterColumn("employees", "branch_id", {
        notNull: true
    });
};
