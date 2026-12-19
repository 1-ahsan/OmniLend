
/**
 * Restructure Products and Installment Plans
 * Introduce centralized audit logging.
 *
 * PostgreSQL + node-pg-migrate
 */

exports.up = (pgm) => {
    pgm.sql(`

        -- =========================================
        -- 1. PRODUCTS
        -- =========================================

        ALTER TABLE products

        ADD COLUMN model_attributes JSONB
            NOT NULL DEFAULT '{}'::jsonb,

        ADD COLUMN updated_at TIMESTAMPTZ
            NOT NULL DEFAULT NOW();


        ALTER TABLE products

        ADD CONSTRAINT chk_product_model_attributes
        CHECK (jsonb_typeof(model_attributes) = 'object');


        -- =========================================
        -- 2. INSTALLMENT PLANS
        -- =========================================

        ALTER TABLE installment_plans

        ADD COLUMN created_branch_id UUID,

        ADD COLUMN created_by_user_id UUID,

        ADD COLUMN approved_by_user_id UUID,

        -- Preserve existing plans as approved.
        ADD COLUMN approval_status VARCHAR(20)
            NOT NULL DEFAULT 'approved',

        ADD COLUMN approved_at TIMESTAMPTZ,

        ADD COLUMN rejection_reason TEXT,

        ADD COLUMN updated_at TIMESTAMPTZ
            NOT NULL DEFAULT NOW();


        ALTER TABLE installment_plans

        ADD CONSTRAINT chk_installment_plan_approval_status
        CHECK (
            approval_status IN (
                'pending',
                'approved',
                'rejected'
            )
        );


        -- New plans must await approval.
        ALTER TABLE installment_plans

        ALTER COLUMN approval_status SET DEFAULT 'pending';


        -- =========================================
        -- 3. PLAN CREATION BRANCH
        -- =========================================

        ALTER TABLE installment_plans

        ADD CONSTRAINT fk_installment_plan_branch

        FOREIGN KEY (tenant_id, created_branch_id)

        REFERENCES branches(tenant_id, id)

        ON DELETE RESTRICT;


        -- =========================================
        -- 4. PLAN CREATOR
        -- =========================================

        ALTER TABLE installment_plans

        ADD CONSTRAINT fk_installment_plan_creator

        FOREIGN KEY (created_by_user_id)

        REFERENCES users(id)

        ON DELETE SET NULL;


        -- =========================================
        -- 5. PLAN APPROVER
        -- =========================================

        ALTER TABLE installment_plans

        ADD CONSTRAINT fk_installment_plan_approver

        FOREIGN KEY (approved_by_user_id)

        REFERENCES users(id)

        ON DELETE SET NULL;


        -- =========================================
        -- 6. PRODUCT -> INSTALLMENT PLAN
        -- =========================================

        -- Existing relationship uses ON DELETE RESTRICT.
        -- Replace it with CASCADE.

        ALTER TABLE installment_plans

        DROP CONSTRAINT installment_plans_tenant_id_product_id_fkey;


        ALTER TABLE installment_plans

        ADD CONSTRAINT fk_installment_plan_product

        FOREIGN KEY (tenant_id, product_id)

        REFERENCES products(tenant_id, id)

        ON DELETE CASCADE;


        -- =========================================
        -- 7. AUDIT LOGS
        -- =========================================

        CREATE TABLE audit_logs (

            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

            tenant_id UUID NOT NULL,

            actor_user_id UUID,

            branch_id UUID,

            action VARCHAR(100) NOT NULL,

            entity_type VARCHAR(100) NOT NULL,

            entity_id UUID NOT NULL,

            old_values JSONB,

            new_values JSONB,

            metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

            -- Tenant ownership
            CONSTRAINT fk_audit_log_tenant

            FOREIGN KEY (tenant_id)

            REFERENCES tenants(id)

            ON DELETE RESTRICT,

            -- User who performed the action
            -- Preserve logs if the account is deleted.
            CONSTRAINT fk_audit_log_actor

            FOREIGN KEY (actor_user_id)

            REFERENCES users(id)

            ON DELETE SET NULL,

            -- Branch where the action originated.
            -- Preserve logs if the branch is deleted.
            CONSTRAINT fk_audit_log_branch

            FOREIGN KEY (branch_id)

            REFERENCES branches(id)

            ON DELETE SET NULL,

            CONSTRAINT chk_audit_old_values

            CHECK (
                old_values IS NULL
                OR jsonb_typeof(old_values) = 'object'
            ),

            CONSTRAINT chk_audit_new_values

            CHECK (
                new_values IS NULL
                OR jsonb_typeof(new_values) = 'object'
            ),

            CONSTRAINT chk_audit_metadata

            CHECK (jsonb_typeof(metadata) = 'object')
        );


        -- =========================================
        -- 8. INDEXES
        -- =========================================

        CREATE INDEX idx_products_model_attributes

        ON products USING GIN(model_attributes);


        CREATE INDEX idx_installment_plans_branch

        ON installment_plans(tenant_id, created_branch_id);


        CREATE INDEX idx_installment_plans_approval

        ON installment_plans(tenant_id, approval_status);


        CREATE INDEX idx_installment_plans_creator

        ON installment_plans(created_by_user_id);


        CREATE INDEX idx_audit_logs_tenant_date

        ON audit_logs(tenant_id, created_at DESC);


        CREATE INDEX idx_audit_logs_actor

        ON audit_logs(tenant_id, actor_user_id, created_at DESC);


        CREATE INDEX idx_audit_logs_entity

        ON audit_logs(tenant_id, entity_type, entity_id);


        CREATE INDEX idx_audit_logs_branch

        ON audit_logs(tenant_id, branch_id, created_at DESC);


        CREATE INDEX idx_audit_logs_action

        ON audit_logs(tenant_id, action, created_at DESC);

    `);
};


exports.down = (pgm) => {

    pgm.sql(`

        -- =========================================
        -- 1. REMOVE AUDIT LOGS
        -- =========================================

        DROP TABLE IF EXISTS audit_logs;


        -- =========================================
        -- 2. RESTORE PRODUCT FK
        -- =========================================

        ALTER TABLE installment_plans

        DROP CONSTRAINT fk_installment_plan_product;


        ALTER TABLE installment_plans

        ADD CONSTRAINT installment_plans_tenant_id_product_id_fkey

        FOREIGN KEY (tenant_id, product_id)

        REFERENCES products(tenant_id, id)

        ON DELETE RESTRICT;


        -- =========================================
        -- 3. REMOVE INSTALLMENT PLAN FKs
        -- =========================================

        ALTER TABLE installment_plans

        DROP CONSTRAINT fk_installment_plan_branch,

        DROP CONSTRAINT fk_installment_plan_creator,

        DROP CONSTRAINT fk_installment_plan_approver;


        -- =========================================
        -- 4. REMOVE INSTALLMENT PLAN COLUMNS
        -- =========================================

        ALTER TABLE installment_plans

        DROP CONSTRAINT chk_installment_plan_approval_status,

        DROP COLUMN created_branch_id,

        DROP COLUMN created_by_user_id,

        DROP COLUMN approved_by_user_id,

        DROP COLUMN approval_status,

        DROP COLUMN approved_at,

        DROP COLUMN rejection_reason,

        DROP COLUMN updated_at;


        -- =========================================
        -- 5. REMOVE PRODUCT COLUMNS
        -- =========================================

        ALTER TABLE products

        DROP CONSTRAINT chk_product_model_attributes,

        DROP COLUMN model_attributes,

        DROP COLUMN updated_at;

    `);
};
