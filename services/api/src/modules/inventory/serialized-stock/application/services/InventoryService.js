import { check } from "../../domain/inventory-unit.js";

export class InventoryService {
    reserveTransferUnits(actor,doc,units,client) {
        check(client?.getTransactionStatus?.()==="T",400,"Active transaction required");
        return this.transfers.reserve.execute(actor,doc,units,client);
    }

    releaseTransferUnits(actor,doc,units,client) {
        check(client?.getTransactionStatus?.()==="T",400,"Active transaction required");
        return this.transfers.release.execute(actor,doc,units,client);
    }

    dispatchTransferUnits(actor,doc,units,client) {
        check(client?.getTransactionStatus?.()==="T",400,"Active transaction required");
        return this.transfers.dispatch.execute(actor,doc,units,client);
    }

    receiveTransferUnits(actor,doc,units,client) {
        check(client?.getTransactionStatus?.()==="T",400,"Active transaction required");
        return this.transfers.receive.execute(actor,doc,units,client);
    }

    resolveUnitCosts(actor, selections, client) {
        return this.costs.execute(actor, selections, client);
    }

    constructor(read, receive, returns, transfers, costs) {
        this.costs = costs;
        this.transfers=transfers;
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
