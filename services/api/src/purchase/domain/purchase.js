import { check, uuid } from "../../shared/validation/references.js";
import { receipt } from "../../inventory/domain/inventory-unit.js";
export { check, uuid };

export function fields(value, allowed) {
    check(value && typeof value === "object" && !Array.isArray(value)
        && Object.keys(value).every(k => allowed.includes(k)),400,"Invalid purchase fields");
}

export function date(value) {
    check(typeof value === "string" && /^[1-9]\d{3}-\d\d-\d\d$/.test(value)
        && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value),400,"Invalid date");
    return value;
}

export function changes(body, extra = []) {
    fields(body, ["notes","purchaseDate","items",...extra]);
    if ("purchaseDate" in body) check(date(body.purchaseDate) <= new Date().toISOString().slice(0,10),400,"Future purchase date");
    if ("notes" in body) check(body.notes === null || (typeof body.notes === "string"
        && body.notes.isWellFormed() && body.notes.length <= 2000 && !body.notes.includes("\0")),400,"Invalid notes");
    if ("vendorId" in body) uuid(body.vendorId);
    if ("items" in body) check(Array.isArray(body.items) && body.items.length,400,"Purchase items required");
}

export function reason(body) {
    check(typeof body.reason === "string" && body.reason.isWellFormed() && body.reason.trim() && body.reason.length <= 500
        && !body.reason.includes("\0"),400,"Reason required");
    return body.reason.trim();
}

export function cost(value) {
    check(typeof value === "string" && /^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(value)
        && /[1-9]/.test(value),400,"Positive decimal unit cost required");
    return value;
}

export function validateItems(items) {
    check(Array.isArray(items) && items.length,400,"Purchase items required");
    for (const item of items) {
        fields(item,["productId","unitCost","quantity","units"]);
        uuid(item.productId);
        cost(item.unitCost);
        check(Number.isSafeInteger(item.quantity) && item.quantity > 0
            && Array.isArray(item.units) && item.units.length === item.quantity,400,"One unit per purchased item required");
        for (const unit of item.units) {
            fields(unit,["serialNumber","imeis"]);
            const serial=unit.serialNumber;
            check(typeof serial==="string" && serial.isWellFormed() && serial.trim()
                && serial.trim().length<=150 && !/[\x00-\x1f\x7f]/.test(serial),400,"Invalid serial");
            check(unit.imeis===undefined || (Array.isArray(unit.imeis)
                && unit.imeis.every(i=>typeof i==="string" && /^\d{15}$/.test(i))),400,"Invalid IMEI");
        }
    }
}

export function batch(purchase) {
    const input = { branchId:purchase.branchId, referenceType:"PURCHASE", referenceId:purchase.id,
        units:purchase.items.flatMap(item => {
            check(item.quantity === item.units.length,409,"Incomplete purchase line");
            cost(item.unitCost);
            return item.units.map(u => ({ ...u, productId:item.productId, purchaseItemId:item.id }));
        }) };
    receipt(input);
    return input;
}

export function cents(amount) {
    return BigInt(amount.replace(".",""));
}

export function difference(before, after) {
    const delta = cents(after)-cents(before);
    const digits = (delta < 0n ? -delta : delta).toString().padStart(3,"0");
    return (delta < 0n ? "-" : "") + digits.slice(0,-2) + "." + digits.slice(-2);
}
