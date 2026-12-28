import { check } from "../../domain/inventory-unit.js";
import { costSelection, resolvedCosts } from "../../domain/cost-selection.js";

export class ResolveUnitCosts {
    constructor(repository) { this.repository = repository; }

    // Caller owns the transaction. No receipt, reservation or movement is created.
    async execute(actor, input, client) {
        check(typeof client?.query === "function" && client.getTransactionStatus?.() === "T",
            400, "Active transaction required");
        check(actor?.role === "MANAGER" && actor.id && actor.tenantId && actor.branchId && actor.employeeId,
            403, "Inventory cost access denied");
        const selection = costSelection(input);
        check(await this.repository.lockCostScope(actor, client), 403, "Inventory cost access denied");
        const rows = await this.repository.unitCosts(actor, selection.map(item => item.inventoryUnitId), client);
        return resolvedCosts(selection, rows);
    }
}
