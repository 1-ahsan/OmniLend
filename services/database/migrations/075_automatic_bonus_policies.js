const requireScope = automatic => `
    CREATE OR REPLACE FUNCTION require_bonus_designations() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF EXISTS (SELECT FROM bonus_policy_designations
            WHERE tenant_id=NEW.tenant_id AND bonus_policy_id=NEW.id) = ${automatic ? "NEW.automatic" : "false"} THEN
            RAISE EXCEPTION 'Invalid bonus designation scope' USING ERRCODE='23514';
        END IF;
        RETURN NULL;
    END $$;
`;

export const up = pgm => pgm.sql(`
    ALTER TABLE bonus_policies ADD automatic boolean NOT NULL DEFAULT false,
        ADD CHECK (NOT automatic OR (bonus_type IN ('SALES','RECOVERY') AND minimum_qualifying_amount IS NULL));
    ${["SALES","RECOVERY"].map(type => `
        ALTER TABLE bonus_policies ADD CONSTRAINT automatic_${type}_dates EXCLUDE USING gist (
            bonus_scope(tenant_id,tenant_id,'[]') WITH &&,
            daterange(effective_from,effective_to,'[)') WITH &&
        ) WHERE (automatic AND bonus_type='${type}');
    `).join("")}
    ${requireScope(true)}
    CREATE FUNCTION reject_automatic_designation() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF EXISTS (SELECT FROM bonus_policies WHERE tenant_id=NEW.tenant_id AND id=NEW.bonus_policy_id AND automatic)
        THEN RAISE EXCEPTION 'Automatic policy is tenant wide' USING ERRCODE='23514'; END IF;
        RETURN NEW;
    END $$;
    CREATE TRIGGER automatic_scope BEFORE INSERT ON bonus_policy_designations
        FOR EACH ROW EXECUTE FUNCTION reject_automatic_designation();
`);

export const down = pgm => pgm.sql(`
    DO $$ BEGIN IF EXISTS (SELECT FROM bonus_policies WHERE automatic) THEN
        RAISE EXCEPTION 'Cannot discard automatic bonus history'; END IF; END $$;
    DROP TRIGGER automatic_scope ON bonus_policy_designations;
    DROP FUNCTION reject_automatic_designation();
    ${requireScope(false)}
    ALTER TABLE bonus_policies DROP CONSTRAINT automatic_sales_dates, DROP CONSTRAINT automatic_recovery_dates;
    ALTER TABLE bonus_policies DROP COLUMN automatic;
`);
