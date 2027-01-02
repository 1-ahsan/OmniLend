import { validReference } from '../../../shared/utils/navigation.js';

const positive = value => Number.isSafeInteger(value) && value > 0;
const decimal = value => typeof value === 'string' && /^\d+(?:\.\d{1,2})?$/.test(value);
const modes = ['cash', 'installment'];

function identifiers(items) {
    const units = new Set();
    if (!Array.isArray(items)) throw new Error('Draft items unavailable.');
    return items.map(({ productId, inventoryUnitId }) => {
        if (!validReference(productId)) throw new Error('Invalid product.');
        if (inventoryUnitId == null) return { productId };
        if (!validReference(inventoryUnitId)) throw new Error('Invalid inventory unit.');
        if (units.has(inventoryUnitId.toLowerCase())) throw new Error('This unit is already selected.');
        units.add(inventoryUnitId.toLowerCase());
        return { productId, inventoryUnitId };
    });
}

export function commercialDraft(data, branchId) {
    if (!branchId || !positive(data?.version) || (data.branchId != null && data.branchId !== branchId)) {
        throw new Error('Commercial draft unavailable for this branch.');
    }
    const items = identifiers(data.items);
    const { version, mode, months, quote, requestedDownPayment } = data;
    if (requestedDownPayment != null && !decimal(requestedDownPayment)) throw new Error('Invalid down payment.');
    const form = { items, mode: modes.includes(mode) ? mode : '', months: positive(months) ? String(months) : '',
        downPayment: requestedDownPayment ?? '' };
    if (quote === null) return { version, form, quote: null };
    const fields = { sellingPrice: 'Selling price', minimumDownPayment: 'Minimum down payment',
        downPayment: 'Down payment', balance: 'Balance' };
    if (!decimal(quote?.sellingPrice)) throw new Error('Invalid selling price.');
    const amounts = [];
    for (const [key, label] of Object.entries(fields)) {
        if (quote[key] == null) continue;
        if (!decimal(quote[key])) throw new Error('Invalid quoted amount.');
        amounts.push([label, quote[key]]);
    }
    const schedule = quote.installments ?? [];
    if (!Array.isArray(schedule) || schedule.some(row => !positive(row?.fromMonth)
        || !positive(row.toMonth) || row.toMonth < row.fromMonth || !decimal(row.amount))) {
        throw new Error('Invalid installment schedule.');
    }
    return { version, form, quote: amounts, schedule };
}

export function effectivePolicy(resource, data) {
    if (data?.configured === false && data.policy == null) return null;
    const p = data?.policy;
    if (typeof data?.configured !== 'boolean' || !p) throw new Error('Invalid policy.');
    if (resource === 'installment-duration') {
        if (!positive(p.minimumMonths) || !positive(p.maximumMonths) || p.minimumMonths > p.maximumMonths) {
            throw new Error('Invalid duration limits.');
        }
        return { minimumMonths: p.minimumMonths, maximumMonths: p.maximumMonths };
    }
    const percentages = [p.minimumCashMarkupPercent, p.minimumInstallmentMarkupPercent, p.minimumDownPaymentPercent];
    if (!percentages.every(value => (typeof value === 'string' || Number.isFinite(value)) && /^\d+(\.\d+)?$/.test(String(value)))) {
        throw new Error('Invalid pricing policy.');
    }
    return percentages.map(String);
}

export function commercialBody(version, form, duration) {
    if (!positive(version)) throw new Error('Reload the draft.');
    const items = identifiers(form.items);
    if (!items.length) return JSON.stringify({ version, items });
    if (!modes.includes(form.mode)) throw new Error('Choose a sale mode.');
    const body = { version, items, mode: form.mode };
    if (form.mode === 'installment') {
        if (form.months !== '') {
            if (!/^[1-9]\d*$/.test(form.months) || Number(form.months) > 2147483647) throw new Error('Enter whole months.');
            body.months = Number(form.months);
            if (duration && (body.months < duration.minimumMonths || body.months > duration.maximumMonths)) {
                throw new Error('Duration is outside the effective policy range.');
            }
        }
        if (form.downPayment !== '') {
            if (!decimal(form.downPayment)) throw new Error('Enter a nonnegative down payment with up to two decimal places.');
            body.downPayment = form.downPayment;
        }
    }
    return JSON.stringify(body);
}
