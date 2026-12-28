import { check, uuid } from "./inventory-unit.js";

export function costSelection(input) {
    check(Array.isArray(input) && input.length > 0, 400, "Inventory selection required");
    const seen = new Set();
    return Array.from(input, item => {
        check(item && typeof item === "object" && !Array.isArray(item)
            && Object.keys(item).every(key => key === "inventoryUnitId" || key === "productId"),
            400, "Invalid inventory selection");
        const inventoryUnitId = uuid(item.inventoryUnitId);
        check(!seen.has(inventoryUnitId), 400, "Duplicate inventory selection");
        seen.add(inventoryUnitId);
        return { inventoryUnitId, productId: uuid(item.productId) };
    });
}

export function resolvedCosts(selection, rows) {
    const byUnit = new Map(rows.map(row => [row.inventoryUnitId, row]));
    check(rows.length === selection.length && byUnit.size === selection.length,
        409, "Selected inventory unavailable");
    return selection.map(({ inventoryUnitId, productId }) => {
        const row = byUnit.get(inventoryUnitId);
        check(row?.productId === productId, 409, "Selected inventory unavailable");
        const { purchaseId, purchaseItemId, originBranchId, unitCost } = row;
        check(purchaseId && purchaseItemId && originBranchId && typeof unitCost === "string"
            && /^(0|[1-9]\d{0,9})\.\d{2}$/.test(unitCost) && unitCost !== "0.00",
            409, "Missing or invalid acquisition cost");
        return { inventoryUnitId, productId, purchaseId, purchaseItemId, originBranchId, unitCost };
    });
}
