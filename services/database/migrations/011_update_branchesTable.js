
exports.up = (pgm) => {
    pgm.sql(`
        ALTER TABLE branches
        ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

        ALTER TABLE branches
        ADD COLUMN status VARCHAR(20)
        NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive'));

        ALTER TABLE branches
        ADD COLUMN deleted_at TIMESTAMP NULL;
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        ALTER TABLE branches
        DROP COLUMN IF EXISTS updated_at;

        ALTER TABLE branches
        DROP COLUMN IF EXISTS status;

        ALTER TABLE branches
        DROP COLUMN IF EXISTS deleted_at;
    `);
};
