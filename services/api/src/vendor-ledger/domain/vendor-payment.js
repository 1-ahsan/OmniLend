import { check, uuid } from "../../inventory/domain/inventory-unit.js";
export { check, uuid };
export const details=["amount","paymentMethod","paymentDate","notes","reference","allocations"];

export function fields(body, allowed) {
    check(body && typeof body==="object" && !Array.isArray(body) &&
        Object.keys(body).every(k=>allowed.includes(k)),400,"Invalid financial fields");
}

export function cents(value) {
    check(typeof value==="string" && /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(value),400,"Invalid amount");
    const [units,decimal=""]=value.split(".");
    return BigInt(units)*100n+BigInt(decimal.padEnd(2,"0"));
}

export function money(n) {
    return String(n/100n)+"."+String(n%100n).padStart(2,"0");
}

function text(value,max) {
    check(typeof value==="string" && value.isWellFormed() && !value.includes("\0") &&
        value.trim() && value.length<=max,400,"Invalid payment text");
    return value.trim();
}

export const reason = body=>text(body.reason,500);

export function allocations(items) {
    check(Array.isArray(items),400,"Invalid allocations");
    const seen=new Set();
    return items.map(item=>{
        fields(item,["purchaseId","amount"]);
        const purchaseId=uuid(item.purchaseId);
        const amount=cents(item.amount);
        check(amount>0n && !seen.has(purchaseId),400,"Invalid or repeated allocation");
        seen.add(purchaseId);
        return {purchaseId,amount:money(amount)};
    });
}

export function payment(input) {
    const amount=cents(input.amount);
    check(amount>0n && ["cash","bank_transfer","card","cheque","other"].includes(input.paymentMethod),
        400,"Invalid amount or payment method");
    const date=input.paymentDate===undefined ? new Date().toISOString() : input.paymentDate;
    check(typeof date==="string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?(Z|[+-]\d\d:\d\d)$/.test(date)
        && !date.startsWith("0000") && Date.parse(date)<=Date.now() && new Date(date.slice(0,10)).toISOString().startsWith(date.slice(0,10)),
        400,"Invalid payment date");
    return {vendorId:uuid(input.vendorId),amount:money(amount),paymentMethod:input.paymentMethod,
        paymentDate:new Date(date).toISOString(),notes:input.notes==null?null:text(input.notes,2000),
        reference:input.reference==null?null:text(input.reference,150),
        allocations:allocations(input.allocations===undefined?[]:input.allocations)};
}

export const sum = items=>items.reduce((total,item)=>total+cents(item.amount),0n);

export async function validateFunds(ctx,next,previous=[]) {
    const {repo,actor,client,vendors}=ctx;
    const balances=await repo.lockPurchases(next,previous);
    const vendor=await vendors.forSettlement(actor,next.vendorId,client);
    const total=sum(next.allocations);
    check(total<=cents(next.amount),409,"Insufficient payment funds");
    const prior=new Map(previous.map(i=>[i.purchaseId,cents(i.amount)]));
    for (const item of next.allocations) {
        const available=balances.get(item.purchaseId);
        check(available!=null && cents(item.amount)<=cents(available)+(prior.get(item.purchaseId)??0n),
            409,"Invalid purchase or insufficient outstanding balance");
    }
    const existing=ctx.old?.status==="approved" ? cents(ctx.old.availableAdvance) : 0n;
    check(vendor.isActive || cents(next.amount)-total<=existing,409,"Inactive vendor cannot receive new advances");
}
