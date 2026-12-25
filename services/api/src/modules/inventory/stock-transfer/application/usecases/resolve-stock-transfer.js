import {check,fields,uuid,note,list,requireState} from "../../domain/stock-transfer.js";

export class ResolveStockTransfer {
    async execute({old,actor,body,repo,inventory,client}) {
        fields(body,["version","attemptId","reason","verified","units"]);
        requireState(old,"discrepancy");
        const reason=note(body.reason);
        const attempt=await repo.latest(old);
        check(body.verified===true && attempt?.id===uuid(body.attemptId),409,"Verify latest inspection");
        const {unexpected,mismatched,missing,damaged}=attempt.receipt;
        check(!unexpected.length && !mismatched.length,409,"Correct unmatched scans before resolution");
        const expected=new Set(old.units.map(u=>u.inventoryUnitId));
        const units=list(body.units).map(entry=>{
            fields(entry,["inventoryUnitId","disposition","evidence"]);
            const id=uuid(entry.inventoryUnitId);
            const disposition=missing.includes(id)?"LOST":damaged.includes(id)?"DAMAGED":"AVAILABLE";
            check(expected.delete(id) && entry.disposition===disposition,409,"Disposition contradicts inspection");
            return {inventoryUnitId:id,disposition,evidence:note(entry.evidence)};
        });
        check(!expected.size,409,"All dispositions required");
        await repo.transition(old,"resolved");
        await inventory.receiveTransferUnits(actor,old,units.map(u=>({...u,
            disposition:u.disposition==="AVAILABLE"?"RECEIVED":u.disposition})),client);
        return {resolution:{attemptId:attempt.id,reason,verified:true,units}};
    }
}
