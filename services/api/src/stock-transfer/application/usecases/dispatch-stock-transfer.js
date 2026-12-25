import {fields,requireState} from "../../domain/stock-transfer.js";

export class DispatchStockTransfer {
    async execute({old,actor,body,repo,inventory,client}) {
        fields(body,["version"]);
        requireState(old,"approved");
        await repo.transition(old,"in_transit");
        await inventory.dispatchTransferUnits(actor,old,old.units,client);
    }
}
