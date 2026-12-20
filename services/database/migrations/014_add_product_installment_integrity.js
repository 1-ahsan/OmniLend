


exports.up = (pgm) => {
    pgm.sql(`

        
        BEGIN;

        -- =========================================
        -- 1. BACKFILL APPROVAL TIMESTAMPS
        -- =========================================

        -- Preserve the original creation time as the
        -- historical approval time for existing plans.

        UPDATE installment_plans
        SET approved_at = created_at
        WHERE approval_status = 'approved'
        AND approved_at IS NULL;


        -- =========================================
        -- 2. ENFORCE TENANT OWNERSHIP OF USERS
        -- =========================================

        -- A composite unique index is required for
        -- tenant-aware foreign key references.

        CREATE UNIQUE INDEX IF NOT EXISTS
            uq_users_tenant_id_id
        ON users (tenant_id, id);


        -- Remove existing single-column foreign keys.

        ALTER TABLE installment_plans
        DROP CONSTRAINT IF EXISTS
            installment_plans_created_by_user_id_fkey;

        ALTER TABLE installment_plans
        DROP CONSTRAINT IF EXISTS
            installment_plans_approved_by_user_id_fkey;


        -- Creator must belong to the same tenant.

        ALTER TABLE installment_plans
        ADD CONSTRAINT fk_installment_plan_creator_tenant
        FOREIGN KEY (tenant_id, created_by_user_id)
        REFERENCES users (tenant_id, id)
        ON DELETE SET NULL (created_by_user_id);


        -- Approver must belong to the same tenant.

        ALTER TABLE installment_plans
        ADD CONSTRAINT fk_installment_plan_approver_tenant
        FOREIGN KEY (tenant_id, approved_by_user_id)
        REFERENCES users (tenant_id, id)
        ON DELETE SET NULL (approved_by_user_id);


        -- =========================================
        -- 3. AUTOMATIC UPDATED_AT MANAGEMENT
        -- =========================================

        CREATE OR REPLACE FUNCTION set_updated_at()
        RETURNS TRIGGER
        LANGUAGE plpgsql
        AS $$
        BEGIN
            NEW.updated_at = NOW();
            RETURN NEW;
        END;
        $$;


        -- Product timestamp trigger.

        CREATE TRIGGER trg_products_updated_at
        BEFORE UPDATE ON products
        FOR EACH ROW
        EXECUTE FUNCTION set_updated_at();


        -- Installment plan timestamp trigger.

        CREATE TRIGGER trg_installment_plans_updated_at
        BEFORE UPDATE ON installment_plans
        FOR EACH ROW
        EXECUTE FUNCTION set_updated_at();


        COMMIT;


    `);
};



exports.down = (pgm) => {
    pgm.sql(`

        BEGIN;

        -- =========================================
        -- 1. DROP TIMESTAMP TRIGGERS
        -- =========================================

        DROP TRIGGER IF EXISTS
            trg_products_updated_at
        ON products;

        DROP TRIGGER IF EXISTS
            trg_installment_plans_updated_at
        ON installment_plans;


        -- =========================================
        -- 2. DROP TRIGGER FUNCTION
        -- =========================================

        DROP FUNCTION IF EXISTS set_updated_at();


        -- =========================================
        -- 3. DROP TENANT-AWARE FOREIGN KEYS
        -- =========================================

        ALTER TABLE installment_plans
        DROP CONSTRAINT IF EXISTS
            fk_installment_plan_creator_tenant;

        ALTER TABLE installment_plans
        DROP CONSTRAINT IF EXISTS
            fk_installment_plan_approver_tenant;


        -- =========================================
        -- 4. RESTORE ORIGINAL FOREIGN KEYS
        -- =========================================

        ALTER TABLE installment_plans
        ADD CONSTRAINT installment_plans_created_by_user_id_fkey
        FOREIGN KEY (created_by_user_id)
        REFERENCES users(id)
        ON DELETE SET NULL;

        ALTER TABLE installment_plans
        ADD CONSTRAINT installment_plans_approved_by_user_id_fkey
        FOREIGN KEY (approved_by_user_id)
        REFERENCES users(id)
        ON DELETE SET NULL;


        -- =========================================
        -- 5. DROP COMPOSITE UNIQUE INDEX
        -- =========================================

        DROP INDEX IF EXISTS uq_users_tenant_id_id;


        COMMIT;

    `);
};
