import { estimate } from '../utils/valuation.js';

export function validateDraft(purchase, selected, reason) {
    const lines = [];
    const errors = [];
    if (!reason.trim() || reason.length > 500 || reason.includes('\0')) errors.push('Provide a reason up to 500 characters.');
    for (const line of purchase.lines) {
        const units = line.units.filter(unit => unit.id && selected.has(unit.id));
        if (units.length) lines.push({ ...line, units, quantity: String(units.length) });
    }
    const summary = estimate(lines);
    if (!selected.size) errors.push('Select at least one eligible unit.');
    const staleSelection = summary.count !== BigInt(selected.size);
    if (staleSelection || summary.value === null) errors.push('Refresh and check the selected units.');
    if (errors.length) return { errors, staleSelection };
    const units = lines.flatMap(line => line.units.map(unit => ({ ...unit, productId: line.productId, unitCost: line.cost })));
    const released = summary.value > purchase.outstanding ? summary.value - purchase.outstanding : 0n;
    return {
        errors,
        record: {
            vendor: purchase.vendor, purchaseId: purchase.id, purchaseReference: purchase.reference,
            branchId: purchase.branchId, reason: reason.trim(), units, totalQuantity: selected.size,
            estimate: summary.value, released, outstanding: purchase.outstanding - summary.value + released,
        },
    };
}
