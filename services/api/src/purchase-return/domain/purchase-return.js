import {reason} from "../../purchase/domain/purchase.js";
import {check,fields,uuid,cents,money} from "../../vendor-ledger/domain/vendor-payment.js";
export {check,fields,uuid,reason};

export function selection(body) {
    check(Array.isArray(body.units) && body.units.length,400,"Select inventory units");
    return body.units.map(unit=>{
        fields(unit,["serialNumber","imei"]);
        check(Object.keys(unit).length===1,400,"One identifier per unit required");
        if ("imei" in unit) {
            check(typeof unit.imei==="string" && /^\d{15}$/.test(unit.imei),400,"Invalid IMEI");
            return {kind:"IMEI",value:unit.imei};
        }
        const value=unit.serialNumber;
        check(typeof value==="string" && value.trim() && value.trim().length<=150 &&
            value.isWellFormed() && !/[\x00-\x1f\x7f]/.test(value),400,"Invalid serial number");
        return {kind:"SERIAL",value:value.trim()};
    });
}

export async function price(repo,purchaseId,selectors,prior) {
    const units=await repo.resolve(purchaseId,selectors,prior?.status==="pending_approval"?prior.id:null);
    check(units.length===selectors.length && new Set(units.map(u=>u.inventoryUnitId)).size===units.length,
        409,"Duplicate or unavailable purchase units");
    const totalAmount=money(units.reduce((n,u)=>n+cents(u.unitCost),0n));
    if (prior) check(totalAmount===prior.totalAmount && units.every((u,i)=>u.unitCost===prior.units[i].unitCost),
        409,"Purchase costs changed");
    return {units,totalAmount,totalQuantity:units.length};
}
