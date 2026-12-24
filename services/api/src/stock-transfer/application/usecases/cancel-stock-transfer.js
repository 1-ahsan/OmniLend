import {check,fields,note,requireState} from "../../domain/stock-transfer.js";

export class CancelStockTransfer {
    async execute({old,actor,body,repo,inventory,client}) {
        fields(body,["version","reason"]);
        requireState(old,"pending_approval","approved");
        check(old.status==="approved" || actor.branchId===old.destinationBranchId,403,"Destination required");
        await repo.transition(old,"cancelled",note(body.reason));
        if (old.status==="approved") await inventory.releaseTransferUnits(actor,old,old.units,client);
    }
}
