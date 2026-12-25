export const up = pgm => pgm.sql(`
    CREATE TABLE person_correction_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        branch_id uuid NOT NULL,
        person_id uuid NOT NULL,
        requested_by uuid NOT NULL,
        requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        updated_by uuid NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn')),
        version integer NOT NULL DEFAULT 1 CHECK (version>0),
        person_version integer NOT NULL CHECK (person_version>0),
        resolved_by uuid,
        resolved_at timestamptz,
        reason_code text CHECK (reason_code IN ('INACCURATE_INFORMATION','INCOMPLETE_INFORMATION','REQUESTER_UNAVAILABLE','OTHER')),
        UNIQUE(tenant_id,id),
        FOREIGN KEY (tenant_id,person_id) REFERENCES persons(tenant_id,id),
        FOREIGN KEY (tenant_id,branch_id) REFERENCES branches(tenant_id,id),
        FOREIGN KEY (tenant_id,requested_by) REFERENCES users(tenant_id,id),
        FOREIGN KEY (tenant_id,updated_by) REFERENCES users(tenant_id,id),
        FOREIGN KEY (tenant_id,resolved_by) REFERENCES users(tenant_id,id),
        CHECK ((status='pending')=(resolved_by IS NULL) AND (status='pending')=(resolved_at IS NULL)),
        CHECK ((status='rejected')=(reason_code IS NOT NULL)),
        CHECK (status<>'withdrawn' OR resolved_by=requested_by)
    );
    CREATE UNIQUE INDEX person_correction_one_pending ON person_correction_requests(tenant_id,person_id)
        WHERE status='pending';
    CREATE INDEX person_correction_queue ON person_correction_requests(tenant_id,branch_id,status,requested_at);
    CREATE INDEX person_correction_history ON person_correction_requests(tenant_id,person_id,requested_at);
    CREATE INDEX person_correction_operator ON person_correction_requests(tenant_id,requested_by,status);
    CREATE TABLE person_correction_payloads (
        tenant_id uuid NOT NULL,
        request_id uuid NOT NULL,
        encrypted_payload bytea NOT NULL CHECK (octet_length(encrypted_payload)>28),
        encryption_version integer NOT NULL CHECK (encryption_version>0),
        PRIMARY KEY (tenant_id,request_id),
        FOREIGN KEY (tenant_id,request_id) REFERENCES person_correction_requests(tenant_id,id) ON DELETE CASCADE
    );

    CREATE FUNCTION guard_person_cnic() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF (NEW.cnic_lookup,NEW.cnic_encrypted,NEW.encryption_version) IS DISTINCT FROM
           (OLD.cnic_lookup,OLD.cnic_encrypted,OLD.encryption_version) THEN
            RAISE EXCEPTION 'Permanent CNIC is immutable' USING ERRCODE='23514';
        END IF;
        RETURN NEW;
    END $$;
    CREATE TRIGGER immutable_person_cnic BEFORE UPDATE ON persons FOR EACH ROW EXECUTE FUNCTION guard_person_cnic();

    CREATE FUNCTION guard_correction_request() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF TG_OP='INSERT' THEN
            IF NEW.status<>'pending' OR NEW.version<>1 THEN
                RAISE EXCEPTION 'Pending request required' USING ERRCODE='23514';
            END IF;
            PERFORM FROM branches WHERE tenant_id=NEW.tenant_id AND id=NEW.branch_id
                AND status='active' AND deleted_at IS NULL FOR SHARE;
            IF NOT FOUND THEN RAISE EXCEPTION 'Branch unavailable' USING ERRCODE='23514'; END IF;
            PERFORM FROM persons WHERE tenant_id=NEW.tenant_id AND id=NEW.person_id
                AND version=NEW.person_version FOR UPDATE;
            IF NOT FOUND THEN RAISE EXCEPTION 'Identity changed' USING ERRCODE='23514'; END IF;
        ELSIF OLD.status<>'pending' OR NEW.version<>OLD.version+1 OR
            (NEW.id,NEW.tenant_id,NEW.branch_id,NEW.person_id,NEW.requested_by,NEW.requested_at,NEW.person_version)
            IS DISTINCT FROM
            (OLD.id,OLD.tenant_id,OLD.branch_id,OLD.person_id,OLD.requested_by,OLD.requested_at,OLD.person_version) THEN
            RAISE EXCEPTION 'Invalid correction transition' USING ERRCODE='23514';
        END IF;
        RETURN NEW;
    END $$;
    CREATE TRIGGER correction_transition BEFORE INSERT OR UPDATE ON person_correction_requests
        FOR EACH ROW EXECUTE FUNCTION guard_correction_request();

    -- Compare final row state at commit so payload cleanup and resolution can share a transaction.
    CREATE FUNCTION check_correction_payload() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE target uuid;
    BEGIN
        IF TG_TABLE_NAME='person_correction_requests' THEN target:=NEW.id;
        ELSIF TG_OP='DELETE' THEN target:=OLD.request_id;
        ELSE target:=NEW.request_id;
        END IF;
        IF TG_OP='UPDATE' AND TG_TABLE_NAME='person_correction_payloads' THEN
            IF (OLD.tenant_id,OLD.request_id) IS DISTINCT FROM (NEW.tenant_id,NEW.request_id) THEN
                RAISE EXCEPTION 'Immutable payload binding' USING ERRCODE='23514';
            END IF;
        END IF;
        IF EXISTS (SELECT FROM person_correction_requests r WHERE r.id=target AND
            (r.status='pending') <> EXISTS (SELECT FROM person_correction_payloads p
                WHERE p.tenant_id=r.tenant_id AND p.request_id=r.id)) THEN
            RAISE EXCEPTION 'Invalid correction payload state' USING ERRCODE='23514';
        END IF;
        RETURN NULL;
    END $$;
    CREATE CONSTRAINT TRIGGER correction_payload_required AFTER INSERT OR UPDATE ON person_correction_requests
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_correction_payload();
    CREATE CONSTRAINT TRIGGER correction_payload_pending AFTER INSERT OR UPDATE OR DELETE ON person_correction_payloads
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_correction_payload();

    CREATE FUNCTION prevent_pending_correction_closure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF EXISTS (SELECT FROM person_correction_requests WHERE tenant_id=OLD.tenant_id
            AND branch_id=OLD.id AND status='pending') THEN
            RAISE EXCEPTION 'Pending corrections' USING ERRCODE='23514', CONSTRAINT='pending_branch_corrections';
        END IF;
        RETURN NEW;
    END $$;
    CREATE TRIGGER branch_pending_corrections BEFORE UPDATE OF status,deleted_at ON branches
        FOR EACH ROW WHEN (NEW.status<>'active' OR NEW.deleted_at IS NOT NULL)
        EXECUTE FUNCTION prevent_pending_correction_closure();
`);

export const down = pgm => pgm.sql(`
    DROP TRIGGER branch_pending_corrections ON branches;
    DROP TRIGGER immutable_person_cnic ON persons;
    DROP TABLE person_correction_payloads,person_correction_requests;
    DROP FUNCTION prevent_pending_correction_closure(),check_correction_payload(),guard_correction_request(),guard_person_cnic();
`);
