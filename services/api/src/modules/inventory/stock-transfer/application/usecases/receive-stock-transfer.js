import {fields,note,inspect,requireState} from "../../domain/stock-transfer.js";

export class ReceiveStockTransfer {
    async execute({old,actor,body,repo,inventory,client}) {
        fields(body,["version","units","notes"]);
        requireState(old,"in_transit","discrepancy");
        const receipt=inspect(old.units,body.units);
        if (body.notes!==undefined) receipt.notes=note(body.notes);
        const matched=receipt.outcome==="MATCHED";
        await repo.transition(old,matched?"received":"discrepancy");
        const {id}=await repo.attempt(old,receipt);
        if (matched) await inventory.receiveTransferUnits(actor,old,old.units,client);
        return {receipt:{...receipt,attemptId:id}};
    }
}
