import { check, uuid } from "../../../../shared/validation/references.js";
export {check,uuid};

export function fields(input,allowed) {
    check(input && typeof input==="object" && !Array.isArray(input) &&
        Object.keys(input).every(k=>allowed.includes(k)),400,"Invalid transfer fields");
}
export function note(value) {
    check(typeof value==="string" && value.trim() && value.length<=500 && !value.includes("\0"),400,"Invalid reason or note");
    return value.trim();
}
export function list(value) {
    check(Array.isArray(value) && value.length,400,"Nonempty list required");
    return value;
}
export function requireState(doc,...states) {
    check(states.includes(doc.status),409,"Invalid transfer status");
}
export function inspect(units,observations) {
    check(Array.isArray(observations),400,"Shipment observations required");
    const seen=new Set();
    const observed=observations.map(scan=>{
        fields(scan,["serialNumber","imeis","damaged"]);
        const {serialNumber,imeis=[],damaged=false}=scan;
        check(typeof serialNumber==="string" && serialNumber.trim() && serialNumber.length<=150 &&
            !serialNumber.includes("\0") && typeof damaged==="boolean" && Array.isArray(imeis) &&
            imeis.every(i=>typeof i==="string" && /^\d{15}$/.test(i)),400,"Invalid inspection");
        for (const key of ["S:"+serialNumber,...imeis]) {
            check(!seen.has(key),400,"Duplicate scan");
            seen.add(key);
        }
        return {serialNumber,imeis:[...imeis].sort(),damaged};
    });
    const expected=new Map(units.map(u=>[u.serialNumber,u]));
    const missing=new Set(units.map(u=>u.inventoryUnitId));
    const unexpected=[],mismatched=[],damaged=[];
    for (const scan of observed) {
        const unit=expected.get(scan.serialNumber);
        if (!unit) { unexpected.push(scan.serialNumber); continue; }
        missing.delete(unit.inventoryUnitId);
        if (unit.imeis.join()!==scan.imeis.join()) mismatched.push(unit.inventoryUnitId);
        if (scan.damaged) damaged.push(unit.inventoryUnitId);
    }
    const outcome=missing.size || unexpected.length || mismatched.length || damaged.length?"DISCREPANCY":"MATCHED";
    return {outcome,observed,missing:[...missing],unexpected,mismatched,damaged,
        expectedQuantity:units.length,matchedQuantity:units.length-missing.size-mismatched.length,
        missingQuantity:missing.size,unexpectedQuantity:unexpected.length};
}
