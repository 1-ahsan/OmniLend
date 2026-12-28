export const up = pgm => pgm.sql(`
    ALTER TABLE sale_drafts
        ADD COLUMN sale_mode text CHECK (sale_mode IN ('cash','installment')),
        ADD COLUMN repayment_months integer CHECK (repayment_months > 0),
        ADD COLUMN requested_down_payment numeric(14,2)
            CHECK (requested_down_payment >= 0 AND requested_down_payment < 'NaN'::numeric),
        ADD COLUMN minimum_down_payment numeric(14,2)
            CHECK (minimum_down_payment >= 0 AND minimum_down_payment < 'NaN'::numeric),
        ADD CONSTRAINT draft_installment_terms CHECK (
            (sale_mode IS NOT DISTINCT FROM 'installment' OR
                (repayment_months IS NULL AND requested_down_payment IS NULL AND minimum_down_payment IS NULL))
            AND (minimum_down_payment IS NULL OR repayment_months IS NOT NULL)
            AND (requested_down_payment IS NULL OR requested_down_payment >= minimum_down_payment)
        );
    CREATE TABLE sale_draft_items (
        tenant_id uuid NOT NULL,
        draft_id uuid NOT NULL,
        position integer NOT NULL CHECK (position > 0),
        product_id uuid NOT NULL,
        inventory_unit_id uuid,
        selling_price numeric(14,2) CHECK (selling_price > 0 AND selling_price < 'NaN'::numeric
            AND inventory_unit_id IS NOT NULL OR selling_price IS NULL),
        PRIMARY KEY (tenant_id,draft_id,position),
        UNIQUE (tenant_id,draft_id,inventory_unit_id),
        FOREIGN KEY (tenant_id,draft_id) REFERENCES sale_drafts(tenant_id,id) ON DELETE CASCADE,
        FOREIGN KEY (tenant_id,product_id) REFERENCES products(tenant_id,id),
        FOREIGN KEY (tenant_id,inventory_unit_id) REFERENCES inventory_units(tenant_id,id)
    );
`);

export const down = pgm => pgm.sql(`
    DO $$ BEGIN
        IF EXISTS (SELECT FROM sale_drafts WHERE sale_mode IS NOT NULL)
            OR EXISTS (SELECT FROM sale_draft_items) THEN
            RAISE EXCEPTION 'Clear commercial draft items before downgrade';
        END IF;
    END $$;
    DROP TABLE sale_draft_items;
    ALTER TABLE sale_drafts DROP CONSTRAINT draft_installment_terms,
        DROP COLUMN minimum_down_payment, DROP COLUMN requested_down_payment,
        DROP COLUMN repayment_months, DROP COLUMN sale_mode;
`);
