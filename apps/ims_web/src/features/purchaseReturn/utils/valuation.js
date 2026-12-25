import { minorUnits, quantity } from '../../purchase/utils/amounts.js';

export function estimate(lines) {
    let count = 0n;
    let value = 0n;
    const items = lines.map(line => {
        const units = quantity(line.quantity);
        if (units === null) throw new Error('Invalid return quantity.');
        count += units;
        const rate = minorUnits(line.returnRate);
        const amount = rate === null ? null : units * rate;
        value = amount === null || value === null ? null : value + amount;
        return { ...line, estimated: amount };
    });
    return { items, count, value };
}
