import {check} from "../../domain/inventory-unit.js";

export class ReleaseTransferUnits {
    constructor(repository) { this.repository=repository; }

    async execute(actor,doc,units,client) {
        check(actor.role==="MANAGER" && [doc.sourceBranchId,doc.destinationBranchId].includes(actor.branchId),403,"Invalid transfer actor");
        await this.repository.applyTransfer(actor,doc,units,"RELEASED",client);
    }
}
