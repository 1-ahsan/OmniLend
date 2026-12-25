import { validateVendor } from '../../vendor/validation/vendor.js';
import { minorUnits } from '../utils/amounts.js';

export function blankUnit() {
    return { serialNumber: '', imeis: '' };
}

function identifiers(unit) {
    return {
        serialNumber: unit.serialNumber.trim(),
        imeis: unit.imeis.trim() ? unit.imeis.trim().split(/[\s,]+/) : [],
    };
}

export function validatePurchase({ vendor, inline, branch, date, notes, lines, reason, id, correction }) {
    const errors = {};
    if (inline) Object.assign(errors, validateVendor(vendor).errors);
    else if (!correction && !vendor?.isActive) errors.vendor = 'Select an active vendor.';
    if (!branch) errors.branch = 'An assigned receiving branch is required.';
    if (!date || date > new Date().toISOString().slice(0, 10)) errors.date = 'Choose a purchase date up to today.';
    if (notes.length > 2000) errors.notes = 'Use at most 2,000 characters for notes.';
    if (id && (!reason.trim() || reason.length > 500)) errors.reason = 'Enter a reason of up to 500 characters.';
    if (!lines.length) errors.lines = 'Add a product.';
    const serials = new Set();
    const phones = new Set();
    for (const line of lines) {
        if (!line.product || (!correction && !line.product.isActive)) errors[line.key + 'product'] = 'Choose an active product.';
        if (!/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(line.cost) || !minorUnits(line.cost)) {
            errors[line.key + 'cost'] = 'Enter a positive unit cost with up to ten whole digits and two decimals.';
        }
        if (correction) continue;
        if (!line.units.length || line.units.length !== Number(line.quantity)) errors.lines = 'Enter one serial number per unit.';
        line.units.forEach((unit, index) => {
            const { serialNumber, imeis } = identifiers(unit);
            const key = line.key + '-' + index;
            const serial = serialNumber.toUpperCase();
            if (!serial || serialNumber.length > 150 || [...unit.serialNumber].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
                errors[key] = 'Enter a serial number up to 150 characters.';
            } else if (serials.has(serial)) errors[key] = 'Duplicate serial number.';
            serials.add(serial);
            for (const imei of imeis) {
                if (!/^\d{15}$/.test(imei)) errors[key] = 'Each IMEI must contain 15 digits.';
                else if (phones.has(imei)) errors[key] = 'Duplicate IMEI.';
                phones.add(imei);
            }
        });
    }
    return errors;
}

export function purchaseBody(draft, original) {
    const body = { purchaseDate: draft.date, notes: draft.notes.trim() || null };
    if (original) {
        body.version = original.version;
        body.reason = draft.reason.trim();
    }
    if (draft.correction) {
        if (draft.date === original.date) delete body.purchaseDate;
        if (body.notes === original.notes) delete body.notes;
        const changes = draft.lines.filter(line => minorUnits(line.cost) !== minorUnits(line.unitCost));
        if (changes.length) body.items = changes.map(line => ({ purchaseItemId: line.id, unitCost: line.cost }));
        return body;
    }
    if (draft.inline) body.vendor = validateVendor(draft.vendor).values;
    else body.vendorId = draft.vendor.id;
    body.items = draft.lines.map(line => ({
        productId: line.product.id, quantity: line.units.length, unitCost: line.cost,
        units: line.units.map(identifiers),
    }));
    return body;
}
