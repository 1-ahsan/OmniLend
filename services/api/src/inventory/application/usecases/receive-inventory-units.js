import { check, receipt } from "../../domain/inventory-unit.js";

export class ReceiveInventoryUnits {
    constructor(repository, audit) {
        this.repository = repository;
        this.audit = audit;
    }

    // Enter before locking purchase rows, or with the same locks already held. Caller owns rollback.
    async execute(actor, input, client) {
        check(actor?.tenantId && ["OWNER","MANAGER"].includes(actor.role), 403, "Receipt access denied");
        const batch = receipt(input);
        const lines = await this.repository.lockReceipt(actor.tenantId, batch, client);
        check(await this.repository.canReceive(actor, batch, client), 403, "Receipt access denied");
        const ids = [];
        for (const unit of batch.units) {
            const line = lines.get(unit.item);
            check(line && line.product_id === unit.product, 409, "Invalid purchase item");
            check(++line.position <= line.quantity, 409, "Purchase quantity exceeded");
            unit.position = line.position;
            unit.quantity = line.quantity;
        }
        for (const unit of batch.units) {
            const { id, quantity } = await this.repository.insert(actor, batch, unit, client);
            await this.audit.log({
                tenantId: actor.tenantId, userId: actor.id, branchId: batch.branch,
                action: "inventory.received", entityType: "inventory_unit", entityId: id,
                oldValues: { availableQuantity: quantity-1 },
                newValues: { productId: unit.product, purchaseId: batch.purchase, purchaseItemId: unit.item,
                    status: "AVAILABLE", availableQuantity: quantity, imeiCount: unit.imeis.length }
            }, client);
            ids.push(id);
        }
        return ids;
    }
}
