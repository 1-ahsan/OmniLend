import { minorUnits } from '../../purchase/utils/amounts.js';

export const methods = ['cash', 'bank_transfer', 'card', 'cheque', 'other'];

export function validatePayment(draft, calculation, original, allocating) {
    const errors = {};
    if (!draft.vendor) errors.vendor = 'Select a vendor.';
    if (!draft.date || !Number.isFinite(Date.parse(draft.date)) || Date.parse(draft.date) > Date.now()) {
        errors.date = 'Choose a valid payment date up to today (UTC).';
    }
    if (!draft.branchId) errors.branch = 'An assigned branch is required.';
    if (!(calculation.payment > 0n)) errors.amount = 'Enter a positive amount with up to 12 whole digits and two decimals.';
    if (!methods.includes(draft.method)) errors.method = 'Choose a payment method.';
    if (original && !allocating && (!draft.reason.trim() || draft.reason.length > 500)) errors.reason = 'Provide a reason up to 500 characters.';
    if (draft.externalReference.length > 150 || draft.notes.length > 2000) errors.text = 'Reference or notes exceed the allowed length.';
    const available = minorUnits(original?.availableAdvance ?? '0');
    if (calculation.errors.size) errors.allocations = 'Correct the allocation amounts.';
    else if (calculation.remaining < 0n) errors.allocations = 'Allocations exceed the available amount.';
    else if (allocating && !calculation.allocations.length) errors.allocations = 'Select at least one purchase.';
    else if (!draft.vendor?.isActive && calculation.remaining > available) errors.allocations = 'Inactive vendors cannot receive new advances.';
    else if (calculation.remaining > 0n && !draft.confirmUnallocated) errors.allocations = 'Confirm the remaining advance.';
    return errors;
}

export function paymentBody(review, original, allocating) {
    const allocations = review.allocations.map(({ purchaseId, amount }) => ({ purchaseId, amount }));
    if (allocating) return { version: original.version, allocations };
    return {
        ...(original ? { version: original.version, reason: review.reason } : { vendorId: review.vendor.id }),
        paymentDate: original?.paymentDate.slice(0, 10) === review.date
            ? original.paymentDate : new Date(review.date).toISOString(),
        amount: review.amount, paymentMethod: review.method, reference: review.externalReference || null,
        notes: review.notes || null, allocations,
    };
}
