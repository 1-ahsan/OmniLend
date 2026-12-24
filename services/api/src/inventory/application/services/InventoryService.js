import { check } from "../../domain/inventory-unit.js";

export class InventoryService {
    constructor(read, receive, returns) {
        this.returns = returns;
        this.read = read;
        this.receive = receive;
    }

    getSummary(actor, filters) { return this.read.execute(actor, "summary", filters); }
    searchUnits(actor, filters) { return this.read.execute(actor, "units", filters); }
    getUnitById(actor, id) { return this.read.execute(actor, "detail", {}, id); }
    getUnitMovements(actor, id, filters) { return this.read.execute(actor, "history", filters, id); }
    searchMovements(actor, filters) { return this.read.execute(actor, "movements", filters); }

    async returnUnits(actor, doc, client) {
        check(client?.getTransactionStatus?.() === "T", 400, "Active transaction required");
        return this.returns.execute(actor, doc, client);
    }

    async receiveUnits(actor, input, client) {
        check(client?.getTransactionStatus?.() === "T", 400, "Active transaction required");
        return this.receive.execute(actor, input, client);
    }
}
