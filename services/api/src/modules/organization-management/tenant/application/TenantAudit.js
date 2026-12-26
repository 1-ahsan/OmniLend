import { PACKAGE_CONFIG } from "../../../../config/packageConfig.js";
import { check } from "../../../../shared/validation/references.js";

const profileFields = ["businessName", "ownerName", "ownerPhone", "email", "ownerCnic",
    "headOfficeAddress", "packageType", "addonModules"];

function safePackage(value) {
    return typeof value === "string" && Object.hasOwn(PACKAGE_CONFIG, value.toLowerCase())
        ? value.toUpperCase() : null;
}

function calendarDate(value) {
    if (!(value instanceof Date)) return value;
    // PostgreSQL DATE arrives at local midnight.
    return [value.getFullYear(), value.getMonth() + 1, value.getDate()]
        .map((part, index) => String(part).padStart(index ? 2 : 4, "0")).join("-");
}

function project(action, tenant, fields) {
    if (!tenant) return null;
    switch (action) {
        case "tenant.created":
            return { status: tenant.status, packageType: safePackage(tenant.packageType),
                subscriptionDue: calendarDate(tenant.subscriptionDue), addonCount: tenant.addonModules.length };
        case "tenant.updated": {
            const values = {};
            if (fields.includes("packageType")) values.packageType = safePackage(tenant.packageType);
            if (fields.includes("addonModules")) values.addonCount = tenant.addonModules.length;
            return values;
        }
        case "tenant.deleted":
            return { status: tenant.status, deletedAt: tenant.deletedAt ?? null };
        case "tenant.suspended":
        case "tenant.activated":
            return { status: tenant.status, suspendedAt: tenant.suspendedAt,
                reasonProvided: Boolean(tenant.suspensionReason) };
        case "tenant.subscription_payment_recorded":
            return { subscriptionDue: calendarDate(tenant.subscriptionDue) };
        default:
            throw new Error("Unsupported tenant audit action");
    }
}

export default class TenantAudit {
    constructor(auditLogService) {
        this.audit = auditLogService;
    }

    async record(action, actor, before, after, client, details = {}) {
        check(actor?.accountType === "platform_admin" && actor.id, 403, "Platform access required");
        if (!client || !after.id || (before && before.id !== after.id)) {
            throw new Error("Invalid tenant audit context");
        }
        const metadata = { important: true };
        if (action === "tenant.deleted") {
            const { revokedAccountCount } = details;
            if (!after.deletedAt || !Number.isInteger(revokedAccountCount) || revokedAccountCount < 0) {
                throw new Error("Invalid tenant deletion audit");
            }
            metadata.revokedAccountCount = revokedAccountCount;
        }
        if (action === "tenant.subscription_payment_recorded") {
            metadata.paymentId = details.paymentId;
            metadata.amount = details.amount;
            metadata.paymentDate = details.paymentDate;
        }
        if (action === "tenant.updated") {
            metadata.changedFields = profileFields.filter(key =>
                JSON.stringify(before[key]) !== JSON.stringify(after[key]));
            metadata.important = metadata.changedFields.includes("packageType");
        }
        await this.audit.log({
            tenantId: after.id, userId: actor.id, branchId: null,
            entityType: "tenant", entityId: after.id, action, metadata,
            oldValues: project(action, before, metadata.changedFields),
            newValues: project(action, after, metadata.changedFields)
        }, client);
    }
}
