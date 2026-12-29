// 058 already enforces nonnegative, two-place rates and the 100% down-payment ceiling.
// Validate all existing versions. Never rewrite a historical policy to fit the new limits.
export const up = pgm => pgm.sql(`
    ALTER TABLE commercial_pricing_policies
        ADD CONSTRAINT commercial_cash_markup_ceiling CHECK (cash_markup <= 1000.00),
        ADD CONSTRAINT commercial_installment_markup_ceiling CHECK (installment_markup <= 1000.00);
`);

export const down = pgm => pgm.sql(`
    ALTER TABLE commercial_pricing_policies
        DROP CONSTRAINT commercial_cash_markup_ceiling,
        DROP CONSTRAINT commercial_installment_markup_ceiling;
`);
