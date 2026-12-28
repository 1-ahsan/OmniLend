// Position zero remains unique when present. No participant data is rewritten.
export const up = pgm => pgm.sql(`
    ALTER TABLE sale_drafts DROP CONSTRAINT sale_draft_buyer;
`);

// PostgreSQL validates existing rows and refuses rollback if any buyer is missing.
export const down = pgm => pgm.sql(`
    ALTER TABLE sale_drafts ADD CONSTRAINT sale_draft_buyer
        FOREIGN KEY (tenant_id,id,buyer_position) REFERENCES sale_draft_participants
        DEFERRABLE INITIALLY DEFERRED;
`);
