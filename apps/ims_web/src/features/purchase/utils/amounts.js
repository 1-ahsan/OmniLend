export function quantity(value) {
    return /^[1-9]\d*$/.test(String(value)) ? BigInt(value) : null;
}

export function minorUnits(value) {
    if (!/^\d+(\.\d{1,2})?$/.test(String(value))) return null;
    const [whole, fraction = ''] = String(value).split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

export function money(amount) {
    if (amount === null) return '—';
    return `${(amount / 100n).toLocaleString('en-US')}.${String(amount % 100n).padStart(2, '0')}`;
}

export function lineTotal(line) {
    const count = quantity(line.quantity);
    const cost = minorUnits(line.cost);
    return count === null || cost === null ? null : count * cost;
}

export function totals(lines) {
    let count = 0n;
    let subtotal = 0n;
    for (const line of lines) {
        const units = quantity(line.quantity);
        const amount = lineTotal(line);
        count = count === null || units === null ? null : count + units;
        subtotal = subtotal === null || amount === null ? null : subtotal + amount;
    }
    return { count, subtotal };
}
