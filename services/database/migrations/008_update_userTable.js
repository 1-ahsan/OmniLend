
export const up = (pgm) => {
    // Add role_id and deleted_at to users
    pgm.addColumns("users", {
        deleted_at: {
            type: "timestamptz",
            notNull: false,
        },
    });

    // Connect users with existing roles
    pgm.addConstraint("users", "fk_users_role", {
        foreignKeys: {
            columns: "role_id",
            references: "roles(id)",
            onDelete: "RESTRICT",
            onUpdate: "CASCADE",
        },
    });

    // Improve role-based queries
    pgm.createIndex("users", "role_id", {
        name: "idx_users_role_id",
    });

    // Improve queries that exclude deleted users
    pgm.createIndex(
        "users",
        "tenant_id",
        {
            name: "idx_users_active_tenant",
            where: "deleted_at IS NULL",
        }
    );
};

export const down = (pgm) => {
    pgm.dropIndex("users", "tenant_id", {
        name: "idx_users_active_tenant",
    });

    pgm.dropIndex("users", "role_id", {
        name: "idx_users_role_id",
    });

    pgm.dropConstraint("users", "fk_users_role");

    pgm.dropColumns("users", ["role_id", "deleted_at"]);
};
