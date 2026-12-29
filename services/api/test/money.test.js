import test from "node:test";
import assert from "node:assert/strict";
import {
    parseMoney, formatMoney, assertFits, add, subtract, multiply,
    parseMarkup, parseDownPaymentRate, percentageUp,
    minimumSellingPrice, minimumDownPayment, distributeInstallments
} from "../src/shared/money.js";

const unitMax = 999_999_999_999n;
const totalMax = 99_999_999_999_999n;

test("exact monetary input and signed formatting", () => {
    for (const [input, expected] of [["0", "0.00"], ["01.2", "1.20"], ["0.01", "0.01"],
        [12.34, "12.34"], [0, "0.00"], ["999999999999.99", "999999999999.99"]]) {
        assert.equal(formatMoney(parseMoney(input, 14)), expected);
    }
    assert.equal(formatMoney(subtract(10n, 11n, 12)), "-0.01");
    assert.equal(formatMoney(-123n), "-1.23");
    assert.equal(formatMoney(9007199254740993123n), "90071992547409931.23");
});

test("reject malformed, coerced and over-precise amounts and rates", () => {
    for (const value of [null, undefined, {}, [], true, 1n, NaN, Infinity, "", " ", "1 ", "1\n",
        "1.", ".1", "+1", "-1", "1,000", "1e2", "0.000", "0.001", 0.001, 0.1 + 0.2,
        "9999999999.9900001", "0".repeat(1000)]) {
        for (const parse of [parseMoney, parseMarkup, parseDownPaymentRate]) {
            assert.throws(() => parse(value, 14), { name: /^(Type|Range)Error$/ });
        }
    }
    assert.throws(() => add(1, 1n, 12), TypeError);
    assert.throws(() => formatMoney(1), TypeError);
    assert.throws(() => percentageUp(1n, "10", 12), TypeError);
});

test("legacy numeric compatibility cannot recover lost JSON digits", () => {
    const decoded = JSON.parse("9999999999.9900001");
    assert.equal(decoded, 9999999999.99);
    assert.equal(parseMoney(decoded, 12), unitMax);
    assert.throws(() => parseMoney("9999999999.9900001", 12), RangeError);
});

test("explicit precision and signed storage bounds", () => {
    for (const [precision, max] of [[12, unitMax], [14, totalMax]]) {
        assert.equal(parseMoney(formatMoney(max), precision), max);
        assert.equal(assertFits(-max, precision), -max);
        assert.throws(() => add(max, 1n, precision), RangeError);
        assert.throws(() => subtract(-max, 1n, precision), RangeError);
        assert.throws(() => parseMoney(formatMoney(max + 1n), precision), RangeError);
    }
    for (const p of [undefined, 13, "12"]) assert.throws(() => assertFits(1n, p), RangeError);
});

test("reject line and aggregate overflow independently", () => {
    const line = multiply(unitMax, 100, 14);
    assert.equal(line, 99_999_999_999_900n);
    assert.throws(() => multiply(unitMax, 101, 14), RangeError);
    assert.equal(add(line, 99n, 14), totalMax);
    assert.throws(() => add(line, 100n, 14), RangeError);
    assert.throws(() => multiply(unitMax, 2_147_483_647, 14), RangeError);
});

test("percentage bounds also apply to direct BigInt callers", () => {
    assert.equal(parseMarkup("1000.00"), 100_000n);
    assert.equal(parseMarkup(12.34), 1234n);
    assert.equal(parseDownPaymentRate("100"), 10_000n);
    assert.equal(minimumDownPayment(totalMax, parseDownPaymentRate(0)), 0n);
    assert.equal(minimumSellingPrice(unitMax, parseMarkup("0")), unitMax);
    assert.throws(() => parseMarkup("1000.01"), RangeError);
    assert.throws(() => parseDownPaymentRate("100.01"), RangeError);
    assert.throws(() => minimumDownPayment(1n, 10_001n), RangeError);
    assert.throws(() => minimumSellingPrice(1n, 100_001n), RangeError);
    assert.throws(() => minimumSellingPrice(-1n, 100n), RangeError);
    assert.throws(() => percentageUp(1n, -1n, 14), RangeError);
});

test("ceil once to paisa including products above Number.MAX_SAFE_INTEGER", () => {
    assert.equal(minimumSellingPrice(1n, 1n), 2n);
    assert.equal(minimumSellingPrice(100n, 100_000n), 1100n);
    assert.equal(minimumDownPayment(1001n, 1000n), 101n);
    assert.equal(minimumDownPayment(totalMax, 10_000n), totalMax);
    assert.equal(minimumDownPayment(totalMax, 9999n), 99_990_000_000_000n);
    assert.equal(percentageUp(10000n, 1n, 12), 1n);
    assert.throws(() => minimumSellingPrice(unitMax, 1n), RangeError);
    assert.throws(() => percentageUp(totalMax, 100_000n, 14), RangeError);
});

test("schedule validates before iteration and allocates extra paisa earliest", () => {
    assert.deepEqual([...distributeInstallments(8n, 3)], [3n, 3n, 2n]);
    assert.deepEqual([...distributeInstallments(3n, 3)], [1n, 1n, 1n]);
    assert.throws(() => distributeInstallments(2n, 3), RangeError);
    assert.throws(() => distributeInstallments(0n, 1), RangeError);
    assert.throws(() => distributeInstallments(totalMax + 1n, 101), RangeError);
    assert.throws(() => distributeInstallments(unitMax * 2n + 1n, 2), RangeError);
    assert.equal(distributeInstallments(2_147_483_647n, 2_147_483_647).next().value, 1n);
    for (const n of [0, -1, 1.25, "3", NaN, Infinity, 2_147_483_648]) {
        assert.throws(() => distributeInstallments(10n, n), RangeError);
        assert.throws(() => multiply(1n, n, 14), RangeError);
    }
});

test("multiple products, mode-specific markup and common duration reconcile", () => {
    const price = rate => add(multiply(minimumSellingPrice(10000n, rate), 2, 14),
        minimumSellingPrice(5000n, rate), 14);
    assert.equal(price(parseMarkup("10")), 27500n);
    const sale = price(parseMarkup("20"));
    const down = 5000n;
    assert.equal(minimumDownPayment(sale, parseDownPaymentRate("15")), 4500n);
    const schedule = [...distributeInstallments(subtract(sale, down, 14), 3)];
    assert.deepEqual(schedule, [8334n, 8333n, 8333n]);
    assert.equal(schedule.reduce((sum, amount) => add(sum, amount, 14), down), sale);
});

test("schedule invariants across all remainders and maximum document balance", () => {
    function verify(balance, duration) {
        const rows = [...distributeInstallments(balance, duration)];
        assert.equal(rows.length, duration);
        assert.equal(rows.reduce((sum, row) => sum + row, 0n), balance);
        assert.ok(rows.every((row, i) => row > 0n && row <= unitMax && (!i || row <= rows[i - 1])));
        assert.ok(rows[0] - rows.at(-1) <= 1n);
    }
    for (let n = 1; n <= 60; n++) {
        for (let r = 0; r < n; r++) verify(BigInt(12345 * n + r), n);
    }
    verify(totalMax, 101);
});
