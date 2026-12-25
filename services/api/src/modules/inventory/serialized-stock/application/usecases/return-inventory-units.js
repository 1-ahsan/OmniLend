import {check} from "../../domain/inventory-unit.js";

export class ReturnInventoryUnits {
    constructor(repository) { this.repository=repository; }

    async execute(actor,doc,client) {
        check(actor.role==="MANAGER" && doc.status==="approved" && actor.id===doc.approvedBy &&
            actor.branchId===doc.branchId,403,"Approved branch return required");
        const count=await this.repository.returnUnits(actor,doc,client);
        check(count===doc.totalQuantity,409,"Incomplete inventory return");
    }
}
