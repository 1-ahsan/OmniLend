import {check} from "../../domain/inventory-unit.js";

export class ReceiveTransferUnits {
    constructor(repository) { this.repository=repository; }

    async execute(actor,doc,units,client) {
        check((actor.role==="OWNER" || actor.role==="MANAGER" && actor.branchId===doc.destinationBranchId),403,"Invalid transfer actor");
        await this.repository.applyTransfer(actor,doc,units,"RECEIVED",client);
    }
}
