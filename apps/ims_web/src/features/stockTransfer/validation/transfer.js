export function validateLines(pair, entries) {
    const errors = new Map();
    const items = [];
    let total = 0;
    for (const line of pair.lines) {
        const entry = entries.get(line.product.id);
        if (!entry) continue;
        const quantity = Number(entry.quantity);
        if (!/^[1-9]\d*$/.test(entry.quantity) || quantity > Math.min(2147483647, line.transferable)) {
            errors.set(line.product.id, 'Enter a whole quantity within available stock.');
        } else {
            items.push({ ...line, quantity });
            total += quantity;
        }
    }
    return { errors, items, total, message: errors.size ? 'Check quantities.' : !items.length ? 'Choose products.' : '' };
}

export function observations(text) {
    const seen = new Set();
    return text.split('\n').filter(line => line.trim()).map(line => {
        const [serialNumber, ...imeis] = line.split(',').map(value => value.trim());
        const damaged = imeis.at(-1)?.toLowerCase() === 'damaged';
        if (damaged) imeis.pop();
        if (!serialNumber || serialNumber.length > 150 || imeis.some(i => !/^\d{15}$/.test(i))) {
            throw new Error('Check serials and 15-digit IMEIs.');
        }
        for (const key of ['serial:' + serialNumber, ...imeis]) {
            if (seen.has(key)) throw new Error('Duplicate serial or IMEI.');
            seen.add(key);
        }
        return { serialNumber, imeis, damaged };
    });
}
