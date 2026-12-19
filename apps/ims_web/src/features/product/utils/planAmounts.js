export function parseAmount(value) {
    if (!/^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(value)) return null;

    const [whole, fraction = ''] = value.split('.');
    const cents = BigInt(whole + fraction.padEnd(2, '0'));
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0 || amount >= 1e21) return null;
    if (BigInt(amount.toFixed(2).replace('.', '')) !== cents) return null;

    return { amount, cents };
}

export function formatTotal(base, monthly, count) {
    if (!base || !monthly || !Number.isSafeInteger(count) || count <= 0) return '';
    const cents = base.cents + monthly.cents * BigInt(count);
    return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}
