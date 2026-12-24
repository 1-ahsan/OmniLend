const protectLink = legacy => `
    CREATE OR REPLACE FUNCTION protect_customer_link() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        ${legacy ? `IF NEW.cnic IS NOT NULL AND (TG_OP='INSERT' OR NEW.cnic IS DISTINCT FROM OLD.cnic) THEN
            RAISE EXCEPTION 'Use protected identity storage' USING ERRCODE='23514';
        END IF;` : ""}
        IF TG_OP='UPDATE' AND OLD.person_id IS NOT NULL AND
            (OLD.person_id,OLD.established_at,OLD.established_by,OLD.established_branch_id,OLD.established_sale_id)
            IS DISTINCT FROM
            (NEW.person_id,NEW.established_at,NEW.established_by,NEW.established_branch_id,NEW.established_sale_id) THEN
            RAISE EXCEPTION 'Immutable customer relationship' USING ERRCODE='23514';
        END IF;
        RETURN NEW;
    END $$;
`;

export const up = pgm => pgm.sql(`
    LOCK TABLE persons, sales, users, branches IN SHARE MODE;
    LOCK TABLE customers IN ACCESS EXCLUSIVE MODE;
    DO $$
    DECLARE profile_columns smallint[];
    BEGIN
        SELECT array_agg(attnum) INTO profile_columns FROM pg_attribute
            WHERE attrelid='customers'::regclass AND NOT attisdropped AND attname IN
            ('name','father_name','cnic','phone','email','address','income','occupation',
             'living_situation','education_level','marital_status');
        -- DROP COLUMN implicitly removes local indexes and checks. Refuse unknown dependencies.
        IF cardinality(profile_columns) IS DISTINCT FROM 11 OR EXISTS (
            SELECT FROM pg_depend d JOIN pg_class i ON i.oid=d.objid
            WHERE d.classid='pg_class'::regclass AND d.refclassid='pg_class'::regclass
            AND d.refobjid='customers'::regclass AND d.refobjsubid=ANY(profile_columns)
            AND i.relkind='i' AND i.relname NOT IN ('idx_customers_name','customers_tenant_id_cnic_key')
        ) OR EXISTS (
            SELECT FROM pg_constraint WHERE conrelid='customers'::regclass AND conkey && profile_columns
            AND contype<>'n' AND conname NOT IN ('customers_income_check','customers_check','customers_tenant_id_cnic_key')
        ) OR EXISTS (
            SELECT FROM pg_trigger WHERE tgrelid='customers'::regclass AND NOT tgisinternal
            AND tgname NOT IN ('customer_link','customer_approval')
        ) THEN RAISE EXCEPTION 'Unexpected Customer profile dependencies'; END IF;
        IF (SELECT count(*) FROM pg_trigger WHERE tgrelid='customers'::regclass AND tgenabled IN ('O','A')
            AND ((tgname='customer_link' AND tgfoid='protect_customer_link()'::regprocedure)
              OR (tgname='customer_approval' AND tgfoid='require_customer_sale()'::regprocedure
                  AND tgdeferrable AND tginitdeferred)))<>2
            OR NOT EXISTS (SELECT FROM pg_index WHERE indrelid='customers'::regclass
                AND indexrelid='idx_customers_name'::regclass AND indisvalid)
            OR (SELECT count(*) FROM pg_constraint WHERE conrelid='customers'::regclass
                AND contype='f' AND convalidated AND confrelid IN
                ('persons'::regclass,'users'::regclass,'branches'::regclass,'sales'::regclass))<>4
            OR NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='customers'::regclass
                AND pg_get_constraintdef(oid)='UNIQUE (tenant_id, person_id)') THEN
            RAISE EXCEPTION 'Unexpected Customer schema. Inspect relationship protections before migration.';
        END IF;
        IF EXISTS (
            SELECT FROM customers c
            LEFT JOIN persons p ON (p.tenant_id,p.id)=(c.tenant_id,c.person_id)
            LEFT JOIN branches b ON (b.tenant_id,b.id)=(c.tenant_id,c.established_branch_id)
            LEFT JOIN users u ON (u.tenant_id,u.id)=(c.tenant_id,c.established_by)
            LEFT JOIN sales s ON (s.tenant_id,s.id,s.customer_id,s.branch_id,s.manager_id)=
                (c.tenant_id,c.established_sale_id,c.id,c.established_branch_id,u.employee_id)
            WHERE p.id IS NULL OR b.id IS NULL OR u.id IS NULL OR c.established_at IS NULL
                OR s.id IS NULL OR s.status NOT IN ('approved','completed') OR c.cnic IS NOT NULL
                OR c.name IS DISTINCT FROM p.name
                OR (c.father_name IS NOT NULL AND c.father_name IS DISTINCT FROM p.father_name)
                OR (c.phone IS NOT NULL AND c.phone IS DISTINCT FROM p.phone)
                OR (c.email IS NOT NULL AND c.email IS DISTINCT FROM p.email)
                OR (c.address IS NOT NULL AND c.address IS DISTINCT FROM p.address)
                OR (c.income IS NOT NULL AND c.income IS DISTINCT FROM p.income)
                OR (c.occupation IS NOT NULL AND c.occupation IS DISTINCT FROM p.occupation)
                OR (c.living_situation IS NOT NULL AND c.living_situation IS DISTINCT FROM p.living_situation)
                OR (c.education_level IS NOT NULL AND c.education_level IS DISTINCT FROM p.education_level)
                OR (c.marital_status IS NOT NULL AND c.marital_status IS DISTINCT FROM p.marital_status)
        ) THEN RAISE EXCEPTION 'Customer reconciliation required' USING ERRCODE='23514'; END IF;
    END $$;

    ${protectLink(false)}
    DROP INDEX idx_customers_name;
    -- PostgreSQL removes the local checks and unique constraint referencing dropped columns.
    ALTER TABLE customers
        ALTER person_id SET NOT NULL, ALTER established_at SET NOT NULL,
        ALTER established_by SET NOT NULL, ALTER established_branch_id SET NOT NULL,
        ALTER established_sale_id SET NOT NULL,
        DROP COLUMN name, DROP COLUMN father_name, DROP COLUMN cnic, DROP COLUMN phone,
        DROP COLUMN email, DROP COLUMN address, DROP COLUMN income, DROP COLUMN occupation,
        DROP COLUMN living_situation, DROP COLUMN education_level, DROP COLUMN marital_status;
`);

export const down = pgm => pgm.sql(`
    ALTER TABLE customers
        ALTER person_id DROP NOT NULL, ALTER established_at DROP NOT NULL,
        ALTER established_by DROP NOT NULL, ALTER established_branch_id DROP NOT NULL,
        ALTER established_sale_id DROP NOT NULL,
        ADD name varchar(150), ADD father_name varchar(150), ADD cnic varchar(30),
        ADD phone varchar(30), ADD email varchar(255), ADD address text,
        ADD income numeric(12,2) CHECK (income IS NULL OR income>=0), ADD occupation varchar(100),
        ADD living_situation varchar(100), ADD education_level varchar(100), ADD marital_status varchar(30),
        ADD UNIQUE(tenant_id,cnic),
        ADD CHECK (num_nonnulls(person_id,established_at,established_by,established_branch_id,established_sale_id)
            IN (0,5) AND (person_id IS NULL OR cnic IS NULL));
    UPDATE customers c SET name=p.name FROM persons p WHERE c.tenant_id=p.tenant_id AND c.person_id=p.id;
    ALTER TABLE customers ALTER name SET NOT NULL;
    CREATE INDEX idx_customers_name ON customers(tenant_id,name);
    ${protectLink(true)}
`);
