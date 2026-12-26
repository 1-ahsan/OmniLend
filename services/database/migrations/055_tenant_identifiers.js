// Index creation fails on existing collisions, including soft-deleted rows.
export const up = pgm => pgm.sql(`
    CREATE UNIQUE INDEX uq_tenants_email_normalized ON tenants (lower(trim(email)));
    CREATE UNIQUE INDEX uq_tenants_cnic_canonical
        ON tenants (regexp_replace(owner_cnic, '[^0-9]', '', 'g'));
`);

export const down = pgm => pgm.sql(`
    DROP INDEX uq_tenants_cnic_canonical;
    DROP INDEX uq_tenants_email_normalized;
`);
