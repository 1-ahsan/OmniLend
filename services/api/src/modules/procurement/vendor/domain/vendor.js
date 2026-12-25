export function check(condition, statusCode, message) {
    if (!condition) throw Object.assign(new Error(message), { statusCode });
}

export function validateId(id) {
    check(typeof id === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id),
        400, "Invalid vendor ID");
}

const limits = {
    name: 150, contactPerson: 150, phone: 30, address: 500,
    alternatePhone: 30, email: 255, city: 100, cnicNtn: 30, notes: 2000
};
const required = ["name", "contactPerson", "phone", "address"];

export function cleanText(value, limit, field) {
    check(typeof value === "string" && value.isWellFormed() && !value.includes("\0")
        && [...value.trim()].length <= limit, 400, "Invalid " + field);
    return value.trim();
}

export function validateVendor(input, partial = false) {
    check(input && typeof input === "object" && !Array.isArray(input) && Object.keys(input).length,
        400, "Vendor fields required");
    const data = {};
    for (const [field, raw] of Object.entries(input)) {
        check(Object.hasOwn(limits, field), 400, "Unknown or protected vendor field");
        let value = raw === null ? null : cleanText(raw, limits[field], field);
        if (required.includes(field)) check(value, 400, field + " is required");
        if (value && ["phone", "alternatePhone"].includes(field)) {
            check(/^\+?\d+(?:[ -]\d+)*$/.test(value), 400, "Invalid phone");
            value = value.replace(/[ -]/g, "");
            check(/^\+?\d{10,15}$/.test(value), 400, "Invalid phone length");
        }
        if (value && field === "email") {
            check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 400, "Invalid email");
            value = value.toLowerCase();
        }
        if (value && field === "cnicNtn") {
            value = value.replace(/[ -]/g, "");
            check(/^(?:\d{7,8}|\d{13})$/.test(value), 400, "Invalid CNIC/NTN");
        }
        data[field] = value || null;
    }
    if (!partial) {
        for (const field of required) check(data[field], 400, field + " is required");
    }
    return data;
}
