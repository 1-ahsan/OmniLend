import { check, fields, uuid } from "../../../identity/person/domain/Person.js";
import { add, subtract, parseMoney, formatMoney } from "../../../../shared/money.js";
import { paymentRanges } from "../../quotation/domain/quotation.js";

export function commercialInput(body, key) {
    check(typeof key==="string" && /^[!-~]{1,100}$/.test(key),400,"Idempotency-Key required");
    fields(body,["version","items","mode","months","downPayment"]);
    const { version, items, mode, months, downPayment } = body;
    check(Number.isSafeInteger(version) && version>0 && Array.isArray(items),400,"Version and items required");
    if (!items.length) {
        fields(body,["version","items"]);
        return {version,items};
    }
    check(["cash","installment"].includes(mode),400,"Invalid mode");
    if (mode==="cash") fields(body,["version","items","mode"]);
    if (months!==undefined) check(Number.isInteger(months) && months>0,400,"Invalid duration");
    if (downPayment!==undefined) {
        check(typeof downPayment==="string",400,"Expected decimal down payment");
        try { parseMoney(downPayment,14); }
        catch (error) {
            if (!(error instanceof RangeError)) throw error;
            check(false,400,"Invalid down payment");
        }
    }
    return {version,mode,months,downPayment,items:items.map(item=>{
        fields(item,["productId","inventoryUnitId"]);
        return {productId:uuid(item.productId),inventoryUnitId:item.inventoryUnitId==null ? null : uuid(item.inventoryUnitId)};
    })};
}

export function savedQuote({mode,months,requestedDownPayment,minimumDownPayment},items) {
    if (!items.length || items.some(item=>item.sellingPrice===null)) return null;
    const total = items.reduce((sum,item)=>add(sum,parseMoney(item.sellingPrice,14),14),0n);
    const sellingPrice = formatMoney(total);
    if (mode==="cash") return {sellingPrice};
    const downPayment = requestedDownPayment ?? minimumDownPayment;
    const balance = subtract(total,parseMoney(downPayment,14),14);
    return {sellingPrice,minimumDownPayment,downPayment,balance:formatMoney(balance),
        installments:paymentRanges(balance,months)};
}
