import { PACKAGE_CONFIG } from "../../../../../config/packageConfig.js";
import { check } from "../../../../../shared/validation/references.js";
import { date } from "../../../../../shared/validation/workforceInputs.js";

const required = ["businessName", "ownerName", "ownerPhone", "email", "ownerCnic",
    "headOfficeAddress", "packageType"];
const profile = [...required, "addonModules"];
const text = value => typeof value === "string" && value.trim() && !value.includes("\0");
const rules = {
    businessName: value => text(value) && value.trim().length >= 2 && value.length <= 180,
    ownerName: value => text(value) && value.trim().length >= 3 && value.length <= 150,
    ownerPhone: value => text(value) && /^\+?[0-9]{10,15}$/.test(value),
    email: value => text(value) && value.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    ownerCnic: value => text(value) && /^\d{5}-\d{7}-\d{1}$/.test(value),
    headOfficeAddress: text,
    packageType: value => text(value) && Object.hasOwn(PACKAGE_CONFIG, value.trim().toLowerCase()),
    addonModules: value => Array.isArray(value) && value.every(text)
};

export function tenantId(id) {
    check(typeof id === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id),
        400, "Invalid tenant ID");
}

function validate(data, create) {
    check(data && typeof data === "object" && !Array.isArray(data), 400, "Expected a tenant object");
    const errors = Object.create(null);
    const value = {};
    for (const key of Object.keys(data)) {
        if (profile.includes(key)) {
            if (rules[key](data[key])) value[key] = data[key];
            else errors[key] = "Invalid " + key;
        } else if (create && key === "status") {
            if (!text(data.status) || data.status.trim().toLowerCase() !== "active")
                errors.status = "New tenants must be active";
        } else if (key !== "subscriptionDue") {
            errors[key] = "Unsupported tenant field: " + key;
        }
    }
    if (value.packageType) value.packageType = value.packageType.trim().toUpperCase();
    if (create) {
        for (const key of required) {
            if (!Object.hasOwn(data, key)) errors[key] = key + " is required";
        }
        value.status = "active";
        value.subscriptionDue = date(data.subscriptionDue);
    } else {
        check(Object.keys(data).some(key => profile.includes(key)), 400, "Expected profile fields");
    }
    return { isValid: !Object.keys(errors).length, errors, value };
}

export class TenantValidator {
    static validateCreateTenant(data) {
        return validate(data, true);
    }

    static validateUpdateTenant(data, tenant) {
        const result = validate(data, false);
        // The admin edit form echoes the date from the serialized GET response.
        if (Object.hasOwn(data, "subscriptionDue")) {
            const due = tenant.subscriptionDue;
            const current = due instanceof Date ? due.toISOString() : due;
            check(data.subscriptionDue === (current?.slice(0, 10) ?? ""),
                400, "Use the payment endpoint to change subscriptionDue");
        }
        return result;
    }
}
