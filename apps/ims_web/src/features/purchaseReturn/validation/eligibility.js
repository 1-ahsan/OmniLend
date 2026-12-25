import { minorUnits } from '../../purchase/utils/amounts.js';

export function requireScope(condition) {
    if (!condition) throw new Error('Return data is outside the authorized scope or no longer eligible.');
}

export function validateEligibility({ purchase, eligible, balances }, user, id) {
    requireScope(purchase.id === id && purchase.branchId === user.branchId);
    const available = new Map();
    for (const unit of eligible) {
        requireScope(unit.inventoryUnitId && unit.purchaseId === id && unit.status === 'AVAILABLE' &&
            unit.returnable === true && unit.serialNumber && !available.has(unit.serialNumber));
        available.set(unit.serialNumber, unit);
    }
    const lines = purchase.lines.map(line => {
        requireScope(minorUnits(line.cost) > 0n && line.units.length === Number(line.quantity));
        const units = line.units.map(unit => {
            const match = available.get(unit.serialNumber);
            if (match) {
                requireScope(match.purchaseItemId === line.id && match.productId === line.productId);
                available.delete(unit.serialNumber);
            }
            return { ...unit, id: match?.inventoryUnitId };
        });
        return { ...line, units, returnRate: line.cost, returnable: units.filter(unit => unit.id).length };
    });
    requireScope(!available.size && balances.every(row => row.branchId === user.branchId));
    const outstanding = balances.find(row => row.id === id);
    const amount = outstanding ? minorUnits(outstanding.outstanding) : 0n;
    requireScope(amount !== null);
    return { ...purchase, lines, outstanding: amount };
}
