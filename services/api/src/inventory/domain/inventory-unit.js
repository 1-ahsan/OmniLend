export function check(ok, statusCode, message) {
    if (!ok) throw Object.assign(new Error(message), { statusCode });
}

export function uuid(value) {
    check(typeof value === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value),
        400, "Invalid inventory reference");
    return value.toLowerCase();
}

export const statuses = ["AVAILABLE","RESERVED","SOLD","IN_TRANSIT","DAMAGED","LOST","RETURNED_TO_VENDOR"];

export function receipt(input) {
    check(input?.referenceType === "PURCHASE" && Array.isArray(input.units) && input.units.length,
        400, "Purchase units required");
    const seen = new Set();
    const units = input.units.map(unit => {
        const serial = unit?.serialNumber;
        const imeis = unit?.imeis === undefined ? [] : unit.imeis;
        check(typeof serial === "string" && serial.trim() && serial.trim().length <= 150
            && !/[\x00-\x1f\x7f]/.test(serial), 400, "Invalid serial");
        check(Array.isArray(imeis) && imeis.every(i => typeof i === "string" && /^\d{15}$/.test(i)),
            400, "Invalid IMEI");
        for (const key of ["SERIAL:" + serial.trim().toUpperCase(), ...imeis.map(i => "IMEI:" + i)]) {
            check(!seen.has(key), 409, "Duplicate identifier");
            seen.add(key);
        }
        return { item: uuid(unit.purchaseItemId), product: uuid(unit.productId), serial: serial.trim(), imeis: [...imeis] };
    });
    return { branch: uuid(input.branchId), purchase: uuid(input.referenceId), units };
}
