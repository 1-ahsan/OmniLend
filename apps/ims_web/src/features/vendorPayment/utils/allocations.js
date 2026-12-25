import { minorUnits, money } from '../../purchase/utils/amounts.js';

export function displayAmount(value) {
    if (value == null) return 'Unavailable';
    const text = String(value);
    const negative = text.startsWith('-');
    const units = minorUnits(negative ? text.slice(1) : text);
    if (units === null) return 'Unavailable';
    return (negative ? '-' : '') + money(units);
}

export const decimal = units => money(units).replaceAll(',', '');

export function paymentUnits(raw) {
    return /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(raw) ? minorUnits(raw) : null;
}

export function allocationRows(outstanding, original, allocating, entries) {
    const rows = new Map(outstanding.map(row => [row.id, {
        ...row, reference: row.referenceNumber, limit: row.outstanding,
    }]));
    if (original && !allocating) {
        for (const { purchaseId, amount } of original.allocations) {
            const row = rows.get(purchaseId) ?? { id: purchaseId, reference: purchaseId };
            const prior = original.status === 'approved' ? minorUnits(amount) : 0n;
            const limit = decimal(minorUnits(row.outstanding ?? '0') + prior);
            rows.set(purchaseId, { ...row, prior: amount, limit });
        }
    }
    for (const id of entries.keys()) {
        if (!rows.has(id)) rows.set(id, { id, reference: id, limit: '0.00' });
    }
    return [...rows.values()];
}

export function calculateAllocations(amount, purchases, entries) {
    const payment = paymentUnits(amount);
    const eligible = new Map(purchases.map(row => [String(row.id), row]));
    const allocations = [];
    const errors = new Map();
    let allocated = 0n;
    for (const [id, raw] of entries) {
        const row = eligible.get(id);
        const value = paymentUnits(raw);
        if (!row || !(value > 0n) || value > minorUnits(row.limit)) {
            errors.set(id, 'Enter a positive amount within the allocation limit.');
        } else if (value > 0n) {
            allocated += value;
            allocations.push({ purchaseId: row.id, reference: row.reference, amount: raw });
        }
    }
    const remaining = payment === null || errors.size ? null : payment - allocated;
    return { payment, allocated: errors.size ? null : allocated, remaining, allocations, errors };
}
