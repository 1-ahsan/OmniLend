import {check} from "../../domain/inventory-unit.js";

export class DispatchTransferUnits {
    constructor(repository) { this.repository=repository; }

    async execute(actor,doc,units,client) {
        check(actor.role==="MANAGER" && actor.branchId===doc.sourceBranchId,403,"Invalid transfer actor");
        await this.repository.applyTransfer(actor,doc,units,"IN_TRANSIT",client);
    }
}
