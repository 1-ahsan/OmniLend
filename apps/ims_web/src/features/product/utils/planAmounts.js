export function parseAmount(value) {
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value) || !/[1-9]/.test(value)) return null;
    const [whole, fraction = ''] = value.split('.');
    return whole + '.' + fraction.padEnd(2, '0');
}
