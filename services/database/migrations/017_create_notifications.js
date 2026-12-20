export const up = pgm => {
    pgm.sql(`
        CREATE TABLE notifications (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT,
            recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
            actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
            type VARCHAR(100) NOT NULL CHECK (btrim(type) <> ''),
            title VARCHAR(150) NOT NULL CHECK (btrim(title) <> ''),
            message VARCHAR(1000) NOT NULL CHECK (btrim(message) <> ''),
            entity_type VARCHAR(100),
            entity_id UUID,
            metadata JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object'),
            deduplication_key VARCHAR(200) CHECK (btrim(deduplication_key) <> ''),
            read_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CHECK ((entity_type IS NULL) = (entity_id IS NULL))
        );

        -- A composite foreign key alone skips validation for NULL platform tenants.
        CREATE FUNCTION check_notification_scope() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            PERFORM 1 FROM users
            WHERE id = NEW.recipient_user_id
              AND tenant_id IS NOT DISTINCT FROM NEW.tenant_id
              AND (tenant_id IS NOT NULL OR account_type = 'platform_admin')
            FOR SHARE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Invalid notification recipient scope' USING ERRCODE = '23503';
            END IF;
            IF NEW.actor_user_id IS NOT NULL THEN
                PERFORM 1 FROM users WHERE id = NEW.actor_user_id
                  AND tenant_id IS NOT DISTINCT FROM NEW.tenant_id FOR SHARE;
                IF NOT FOUND THEN
                    RAISE EXCEPTION 'Invalid notification actor scope' USING ERRCODE = '23503';
                END IF;
            END IF;
            RETURN NEW;
        END $$;

        CREATE TRIGGER notification_scope BEFORE INSERT OR UPDATE OF
            tenant_id, recipient_user_id, actor_user_id ON notifications
            FOR EACH ROW EXECUTE FUNCTION check_notification_scope();

        CREATE FUNCTION protect_notification_scope() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF EXISTS (SELECT 1 FROM notifications
                       WHERE recipient_user_id = OLD.id OR actor_user_id = OLD.id) THEN
                RAISE EXCEPTION 'Cannot move a notification user between tenants' USING ERRCODE = '23503';
            END IF;
            RETURN NEW;
        END $$;
        CREATE TRIGGER notification_user_scope BEFORE UPDATE OF tenant_id ON users
            FOR EACH ROW WHEN (OLD.tenant_id IS DISTINCT FROM NEW.tenant_id)
            EXECUTE FUNCTION protect_notification_scope();

        CREATE UNIQUE INDEX uq_notification_delivery
            ON notifications(recipient_user_id, deduplication_key)
            WHERE deduplication_key IS NOT NULL;
        CREATE INDEX idx_notification_inbox
            ON notifications(recipient_user_id, tenant_id, created_at DESC, id DESC);
        CREATE INDEX idx_notification_unread
            ON notifications(recipient_user_id, tenant_id, created_at DESC, id DESC)
            WHERE read_at IS NULL;
        CREATE INDEX idx_notification_actor ON notifications(actor_user_id)
            WHERE actor_user_id IS NOT NULL;

        INSERT INTO permissions(code, description)
            VALUES ('notification:own', 'View and mark own notifications as read');
        INSERT INTO role_permissions(role_id, permission_id)
            SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
            WHERE p.code = 'notification:own'
              AND r.name IN ('SUPER_ADMIN','OWNER','MANAGER','DATA_OPERATOR');
    `);
};

export const down = pgm => {
    pgm.sql(`
        DELETE FROM role_permissions WHERE permission_id IN
            (SELECT id FROM permissions WHERE code = 'notification:own');
        DELETE FROM permissions WHERE code = 'notification:own';
        DROP TRIGGER notification_user_scope ON users;
        DROP FUNCTION protect_notification_scope();
        DROP TABLE notifications;
        DROP FUNCTION check_notification_scope();
    `);
};
