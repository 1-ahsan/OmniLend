export function check(ok, statusCode, message) {
    if (!ok) throw Object.assign(new Error(message), { statusCode });
}

export function uuid(value) {
    check(typeof value === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value),
        400, "Invalid inventory reference");
    return value.toLowerCase();
}
