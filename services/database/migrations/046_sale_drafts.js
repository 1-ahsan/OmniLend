export const up = pgm => pgm.sql(`
    CREATE TABLE sale_draft_counters (
        tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
        last_number bigint NOT NULL CHECK (last_number > 0)
    );
    CREATE TABLE sale_drafts (
        tenant_id uuid NOT NULL,
        id uuid NOT NULL,
        branch_id uuid NOT NULL,
        created_by uuid NOT NULL,
        number bigint NOT NULL CHECK (number > 0),
        version integer NOT NULL DEFAULT 1 CHECK (version > 0),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        buyer_position integer NOT NULL DEFAULT 0 CHECK (buyer_position = 0),
        PRIMARY KEY (tenant_id,id),
        UNIQUE (tenant_id,number),
        FOREIGN KEY (tenant_id,branch_id) REFERENCES branches(tenant_id,id),
        FOREIGN KEY (tenant_id,created_by) REFERENCES users(tenant_id,id)
    );
    CREATE INDEX sale_draft_branch ON sale_drafts(tenant_id,branch_id,number);
    CREATE TABLE sale_draft_audit (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        tenant_id uuid NOT NULL,
        draft_id uuid NOT NULL,
        actor_id uuid NOT NULL,
        action text NOT NULL,
        old_values jsonb,
        new_values jsonb,
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        FOREIGN KEY (tenant_id,draft_id) REFERENCES sale_drafts ON DELETE CASCADE,
        FOREIGN KEY (tenant_id,actor_id) REFERENCES users(tenant_id,id)
    );
    CREATE INDEX sale_draft_history ON sale_draft_audit(tenant_id,draft_id,id);
    CREATE TABLE sale_draft_requests (
        tenant_id uuid NOT NULL,
        draft_id uuid NOT NULL,
        actor_id uuid NOT NULL,
        request_key bytea NOT NULL,
        fingerprint bytea NOT NULL,
        version integer NOT NULL,
        PRIMARY KEY (tenant_id,actor_id,request_key),
        FOREIGN KEY (tenant_id,draft_id) REFERENCES sale_drafts ON DELETE CASCADE,
        FOREIGN KEY (tenant_id,actor_id) REFERENCES users(tenant_id,id)
    );
    CREATE INDEX sale_draft_replays ON sale_draft_requests(tenant_id,draft_id);
`);
export const down = pgm => pgm.sql(`
    DROP TABLE sale_draft_requests, sale_draft_audit, sale_drafts, sale_draft_counters;
`);
