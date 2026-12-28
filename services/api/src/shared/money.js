// Amounts are paisa. Rates are hundredths of one percent.
const maxUnit = 999_999_999_999n;
const maxTotal = 99_999_999_999_999n;
const hundredPercent = 10_000n;
const maxMarkup = 100_000n;

function integer(value) {
    if (typeof value !== "bigint") throw new TypeError("Expected a BigInt.");
    return value;
}

function bounded(value, maximum) {
    if (integer(value) < 0n || value > maximum) throw new RangeError("Value outside allowed range.");
    return value;
}

function count(value) {
    if (!Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
        throw new RangeError("Expected a positive PostgreSQL integer.");
    }
    return BigInt(value);
}

// Legacy JSON numbers have already lost their original spelling and possibly digits.
function parseHundredths(value) {
    if (typeof value !== "string" && !Number.isFinite(value)) {
        throw new TypeError("Expected a decimal string or finite number.");
    }
    const text = String(value);
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(text)) {
        throw new RangeError("Expected a nonnegative decimal with at most two fractional digits.");
    }
    const [whole, fraction = ""] = text.split(".");
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function assertFits(amount, precision) {
    if (precision !== 12 && precision !== 14) throw new RangeError("Expected precision 12 or 14.");
    const limit = precision === 12 ? maxUnit : maxTotal;
    if (integer(amount) < -limit || amount > limit) {
        throw new RangeError(`Amount exceeds NUMERIC(${precision},2).`);
    }
    return amount;
}

export function parseMoney(value, precision) {
    return assertFits(parseHundredths(value), precision);
}

export function formatMoney(amount) {
    const negative = integer(amount) < 0n;
    const digits = (negative ? -amount : amount).toString().padStart(3, "0");
    return (negative ? "-" : "") + digits.slice(0, -2) + "." + digits.slice(-2);
}

export function add(left, right, precision) {
    return assertFits(integer(left) + integer(right), precision);
}

export function subtract(left, right, precision) {
    return assertFits(integer(left) - integer(right), precision);
}

export function multiply(amount, quantity, precision) {
    return assertFits(integer(amount) * count(quantity), precision);
}

export function parseMarkup(value) {
    return bounded(parseHundredths(value), maxMarkup);
}

export function parseDownPaymentRate(value) {
    return bounded(parseHundredths(value), hundredPercent);
}

export function percentageUp(amount, rate, precision) {
    bounded(amount, maxTotal);
    bounded(rate, maxMarkup);
    // Retain the complete product until the only rounding step.
    return assertFits((amount * rate + hundredPercent - 1n) / hundredPercent, precision);
}

export function minimumSellingPrice(unitCost, markup) {
    bounded(unitCost, maxUnit);
    return add(unitCost, percentageUp(unitCost, markup, 12), 12);
}

export function minimumDownPayment(sellingPrice, rate) {
    bounded(rate, hundredPercent);
    return percentageUp(sellingPrice, rate, 14);
}

// Validate eagerly, then yield positive NUMERIC(12,2) amounts in due order.
export function distributeInstallments(balance, duration) {
    const periods = count(duration);
    if (assertFits(balance, 14) < periods) {
        throw new RangeError("Each installment requires at least one paisa.");
    }
    const base = balance / periods;
    const remainder = balance % periods;
    assertFits(base + (remainder ? 1n : 0n), 12);

    return (function* () {
        for (let i = 0n; i < periods; i++) yield i < remainder ? base + 1n : base;
    })();
}
