import {fields,note,requireState} from "../../domain/stock-transfer.js";

export class RejectStockTransfer {
    async execute({old,body,repo}) {
        fields(body,["version","reason"]);
        requireState(old,"pending_approval");
        await repo.transition(old,"rejected",note(body.reason));
    }
}
