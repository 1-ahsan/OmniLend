export function fail(statusCode, message) {
    throw Object.assign(new Error(message), { statusCode });
}

export function validateId(id) {
    if (typeof id !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
        fail(400, "Invalid product ID.");
    }
}

function text(value, field, max = Infinity) {
    if (typeof value !== "string" || /[\0\uD800-\uDFFF]/u.test(value) || [...value].length > max) {
        fail(400, "Invalid " + field + ".");
    }
    return value.trim();
}

export function productFields(body, creating = false) {
    if (!body || typeof body !== "object" || Array.isArray(body)) fail(400, "Product data required.");
    const fields = {};
    if (creating || "name" in body || "cname" in body) {
        if ("name" in body && "cname" in body && body.name !== body.cname) fail(400, "Conflicting product names.");
        fields.name = text("name" in body ? body.name : body.cname, "name", 180);
        if (!fields.name) fail(400, "Product name is required.");
    }
    for (const field of ["company", "model", "description"]) {
        if (field in body) {
            fields[field] = body[field] === null ? null :
                text(body[field], field, field === "description" ? Infinity : 120) || null;
        }
    }
    if ("isActive" in body) {
        if (typeof body.isActive !== "boolean") fail(400, "isActive must be boolean.");
        fields.isActive = body.isActive;
    }
    if ("modelAttributes" in body) {
        let value = body.modelAttributes;
        if (typeof value === "string") {
            try { value = JSON.parse(value); }
            catch { fail(400, "Invalid modelAttributes JSON."); }
        }
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            fail(400, "modelAttributes must be an object.");
        }
        // PostgreSQL JSONB rejects NUL and unmatched surrogates, including in nested keys.
        const pending = [value];
        while (pending.length) {
            const part = pending.pop();
            if (part && typeof part === "object") {
                for (const [key, child] of Object.entries(part)) pending.push(key, child);
            } else if ((typeof part === "string" && /[\0\uD800-\uDFFF]/u.test(part)) ||
                (typeof part === "number" && !Number.isFinite(part))) {
                fail(400, "Invalid modelAttributes value.");
            }
        }
        fields.modelAttributes = value;
    }
    if (!Object.keys(fields).length) fail(400, "Product update data is required.");
    return fields;
}

export function directoryFilters({ search, isActive, page, limit }) {
    const filters = {};
    if (search !== undefined) filters.search = text(search, "search", 180);
    if (isActive !== undefined) {
        if (!["true", "false"].includes(isActive)) fail(400, "Invalid isActive filter.");
        filters.isActive = isActive === "true";
    }
    if (page !== undefined || limit !== undefined) {
        for (const [key, value, max] of [["page", page ?? "1", 2147483647], ["limit", limit ?? "20", 100]]) {
            if (typeof value !== "string" || !/^[1-9]\d*$/.test(value) || Number(value) > max) {
                fail(400, "Invalid " + key + ".");
            }
            filters[key] = Number(value);
        }
    }
    return filters;
}
