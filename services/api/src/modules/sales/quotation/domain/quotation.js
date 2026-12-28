import { check } from "../../../../shared/validation/references.js";
import {
    parseMoney, formatMoney, add, subtract, multiply, parseMarkup, parseDownPaymentRate,
    minimumSellingPrice, minimumDownPayment, distributeInstallments
} from "../../../../shared/money.js";

// Quote equal consecutive payments as ranges. This stays bounded even at PostgreSQL's
// maximum month count. The shared distributor guarantees only two adjacent amounts.
export function paymentRanges(balance, months) {
    if (balance === 0n) return [];
    const first = distributeInstallments(balance, months).next().value;
    const lower = subtract(first, 1n, 12);
    // Each period above the lower amount contributes exactly one extra paisa.
    const count = Number(subtract(balance, multiply(lower, months, 14), 14));
    const ranges = [{ fromMonth:1, toMonth:count, amount:formatMoney(first) }];
    let sum = multiply(first, count, 14);
    if (count < months) {
        ranges.push({ fromMonth:count+1, toMonth:months, amount:formatMoney(lower) });
        sum = add(sum, multiply(lower, months-count, 14), 14);
    }
    check(sum === balance, 500, "Quotation reconciliation failed");
    return ranges;
}

export function calculateQuotation({ mode, months, downPayment }, units, { pricing, duration }) {
    const financed = mode === "installment";
    if (financed) {
        check(Number.isInteger(months) && months >= duration.minimumMonths && months <= duration.maximumMonths,
            400, "Duration outside policy");
        check(downPayment === undefined || typeof downPayment === "string", 400, "Expected decimal down payment");
    }
    try {
        const markup = parseMarkup(financed ? pricing.minimumInstallmentMarkupPercent : pricing.minimumCashMarkupPercent);
        let total = 0n;
        const items = units.map(({inventoryUnitId, productId, unitCost}) => {
            const price = minimumSellingPrice(parseMoney(unitCost, 12), markup);
            total = add(total, price, 14);
            return { inventoryUnitId, productId, sellingPrice:formatMoney(price) };
        });
        const quote = { mode, items, sellingPrice:formatMoney(total), pricingPolicyId:pricing.id };
        if (!financed) return quote;
        const minimum = minimumDownPayment(total, parseDownPaymentRate(pricing.minimumDownPaymentPercent));
        const paid = downPayment === undefined ? minimum : parseMoney(downPayment, 14);
        check(paid >= minimum && paid <= total, 400, "Down payment outside permitted range");
        const balance = subtract(total, paid, 14);
        const installments = paymentRanges(balance, months);
        check(add(paid, balance, 14) === total, 500, "Quotation reconciliation failed");
        return { ...quote, durationPolicyId:duration.id, months, minimumDownPayment:formatMoney(minimum),
            downPayment:formatMoney(paid), balance:formatMoney(balance), installments };
    } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        check(false, 400, "Invalid amount or unsupported quotation range");
    }
}
