import {check,fields,uuid,list,requireState} from "../../domain/stock-transfer.js";

export class ApproveStockTransfer {
    async execute({old,actor,body,repo,inventory,client}) {
        fields(body,["version","items"]);
        requireState(old,"pending_approval");
        check(actor.id!==old.requestedBy,403,"Requester cannot approve");
        const items=new Map(old.items.map(i=>[i.id,i]));
        const units=[];
        for (const line of list(body.items)) {
            fields(line,["transferItemId","unitIds"]);
            const id=uuid(line.transferItemId);
            const selected=list(line.unitIds);
            check(items.get(id)?.quantity===selected.length,409,"Invalid item selection");
            items.delete(id);
            for (const unit of selected) units.push({inventoryUnitId:uuid(unit),transferItemId:id});
        }
        check(!items.size,409,"Full approval required");
        await repo.transition(old,"approved");
        await inventory.reserveTransferUnits(actor,old,units,client);
    }
}
