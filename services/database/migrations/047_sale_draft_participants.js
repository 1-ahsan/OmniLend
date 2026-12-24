const codes = ["view","create","update","discard"].map(action => "'sale_draft:" + action + "'").join(",");
export const up = pgm => pgm.sql(`
    CREATE TABLE sale_draft_participants (
        tenant_id uuid NOT NULL,
        draft_id uuid NOT NULL,
        position integer NOT NULL CHECK (position >= 0),
        cnic_lookup bytea NOT NULL CHECK (octet_length(cnic_lookup)=32),
        person_id uuid,
        encrypted bytea,
        encryption_version integer,
        PRIMARY KEY (tenant_id,draft_id,position),
        UNIQUE (tenant_id,draft_id,cnic_lookup),
        FOREIGN KEY (tenant_id,draft_id) REFERENCES sale_drafts ON DELETE CASCADE,
        FOREIGN KEY (tenant_id,person_id) REFERENCES persons(tenant_id,id),
        CHECK ((person_id IS NOT NULL AND encrypted IS NULL AND encryption_version IS NULL)
            OR (person_id IS NULL AND encrypted IS NOT NULL AND encryption_version IS NOT NULL AND encryption_version>0))
    );
    CREATE INDEX sale_participant_lookup ON sale_draft_participants(tenant_id,cnic_lookup);
    -- Position zero is the single buyer, including during whole-list replacement.
    ALTER TABLE sale_drafts ADD CONSTRAINT sale_draft_buyer
        FOREIGN KEY (tenant_id,id,buyer_position) REFERENCES sale_draft_participants
        DEFERRABLE INITIALLY DEFERRED;
    INSERT INTO permissions(code,description) VALUES
        ('sale_draft:view','View sale drafts'),('sale_draft:create','Create sale drafts'),
        ('sale_draft:update','Edit sale drafts'),('sale_draft:discard','Discard sale drafts');
    INSERT INTO role_permissions(role_id,permission_id)
        SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE p.code IN (${codes})
        AND (r.name IN ('MANAGER','DATA_OPERATOR') OR (r.name='OWNER' AND p.code='sale_draft:view'));
`);
export const down = pgm => pgm.sql(`
    DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code IN (${codes}));
    DELETE FROM permissions WHERE code IN (${codes});
    ALTER TABLE sale_drafts DROP CONSTRAINT sale_draft_buyer;
    DROP TABLE sale_draft_participants;
`);
