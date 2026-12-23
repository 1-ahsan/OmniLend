const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export function requireValid(condition) {
    if (!condition) throw Object.assign(new Error("Invalid notification input"), { statusCode: 400 });
}

export function validId(value) {
    requireValid(typeof value === "string" && uuid.test(value));
    return value.toLowerCase();
}

function field(value, max) {
    requireValid(typeof value === "string" && value.trim() && value.length <= max);
    return value.trim();
}

export function validateScope(user) {
    validId(user.id);
    if (user.accountType === "platform_admin") requireValid(user.tenantId === null);
    else {
        requireValid(["tenant_owner", "tenant_manager", "tenant_user"].includes(user.accountType));
        validId(user.tenantId);
    }
}

export default class Notification {
    constructor(data) {
        if (data.platform === true) {
            requireValid(data.tenantId === null);
            this.tenantId = null;
        } else {
            this.tenantId = validId(data.tenantId);
        }
        requireValid(Array.isArray(data.recipientUserIds) && data.recipientUserIds.length > 0);
        this.recipientUserIds = [...new Set(data.recipientUserIds.map(validId))];
        this.actorUserId = data.actorUserId == null ? null : validId(data.actorUserId);
        this.type = field(data.type, 100);
        this.title = field(data.title, 150);
        this.message = field(data.message, 1000);
        requireValid(!/\b(password|passcode|otp|secret|token|cnic)\s*[:=]|\bbearer\s+\S+|\b\d{5}-\d{7}-\d\b/i
            .test([this.type, this.title, this.message].join(" ")));
        requireValid((data.entityType == null) === (data.entityId == null));
        this.entityType = data.entityType == null ? null : field(data.entityType, 100);
        this.entityId = data.entityId == null ? null : validId(data.entityId);
        this.deduplicationKey = data.deduplicationKey == null ? null : field(data.deduplicationKey, 200);
        const metadata = data.metadata ?? {};
        requireValid(typeof metadata === "object" && !Array.isArray(metadata)
            && Object.keys(metadata).every(key => key === "important" && typeof metadata[key] === "boolean"));
        this.metadata = metadata.important === undefined ? {} : { important: metadata.important };
    }
}
