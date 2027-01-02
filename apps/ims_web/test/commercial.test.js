import test from 'node:test';
import assert from 'node:assert/strict';
import { commercialBody, commercialDraft, effectivePolicy } from '../src/features/saleDraft/utils/commercial.js';

const productId = crypto.randomUUID();
const inventoryUnitId = crypto.randomUUID();
const items = [{ productId, inventoryUnitId, label: 'Display only' }, { productId }];
const form = { items, mode: 'installment', months: '6', downPayment: '9007199254740993.01' };
const limits = { minimumMonths: 6, maximumMonths: 12 };

test('one installment duration, decimal strings and only supported identifiers', () => {
    const body = JSON.parse(commercialBody(4, form, limits));
    assert.deepEqual(body, { version: 4, mode: 'installment', items: [{ productId, inventoryUnitId }, { productId }],
        months: 6, downPayment: form.downPayment });
    assert.equal(JSON.parse(commercialBody(4, { ...form, downPayment: '' })).downPayment, undefined);
    assert.equal(JSON.parse(commercialBody(4, { ...form, downPayment: '0.00' })).downPayment, '0.00');
    assert.deepEqual(Object.keys(JSON.parse(commercialBody(4, { ...form, mode: 'cash' }))), ['version', 'items', 'mode']);
});

test('invalid references, duplicate units, decimals and durations are rejected', () => {
    for (const value of ['0', '6.0', '5', '13', '1e1', '9007199254740993']) {
        assert.throws(() => commercialBody(1, { ...form, months: value }, limits));
    }
    for (const value of ['1.234', '-1', '1e2', 1, null, ' 1']) {
        assert.throws(() => commercialBody(1, { ...form, downPayment: value }));
    }
    for (const value of [[items[0], items[0]], [{ productId: 'bad' }], [{ productId, inventoryUnitId: 'bad' }]]) {
        assert.throws(() => commercialBody(1, { ...form, items: value }));
    }
    assert.throws(() => commercialBody(0, form));
    assert.throws(() => commercialBody(1, { ...form, mode: '' }));
});

test('null quotes stay unavailable, omitted mode needs explicit selection, the requested amount is distinct from the minimum', () => {
    const data = { version: 3, branchId: 'a', items, quote: null };
    assert.equal(commercialDraft(data, 'a').quote, null);
    assert.throws(() => commercialDraft(data, 'b'));
    assert.throws(() => commercialDraft({ ...data, quote: { sellingPrice: 1 } }, 'a'));
    const draft = commercialDraft({ ...data, quote: { sellingPrice: '12.34', downPayment: '2.34', balance: '10.00' } }, 'a');
    assert.equal(draft.form.downPayment, '');
    assert.equal(commercialDraft({ ...data, requestedDownPayment: '2.34' }, 'a').form.downPayment, '2.34');
    assert.deepEqual(JSON.parse(commercialBody(1, { items: [] })), { version: 1, items: [] });
    assert.equal(JSON.parse(commercialBody(1, { ...form, months: '' })).months, undefined);
    assert.equal(draft.form.mode, '');
    assert.equal(draft.form.months, '');
    assert.deepEqual(draft.quote.map(row => row[1]), ['12.34', '2.34', '10.00']);
});

test('effective default and configured policies remain distinct from a missing policy', () => {
    assert.deepEqual(effectivePolicy('installment-duration', { configured: false, policy: limits }), limits);
    assert.equal(effectivePolicy('commercial-pricing', { configured: false, policy: null }), null);
    assert.deepEqual(effectivePolicy('commercial-pricing', { configured: true, policy: {
        minimumCashMarkupPercent: '10.00', minimumInstallmentMarkupPercent: '12.50', minimumDownPaymentPercent: '5.00',
    } }), ['10.00', '12.50', '5.00']);
    assert.throws(() => effectivePolicy('installment-duration', { configured: true, policy: {} }));
});

test('commercial read preserves saved installment terms, actual request and server schedule', () => {
    const installments = [{ fromMonth: 1, toMonth: 4, amount: '20.00' }];
    const draft = commercialDraft({ version: 4, items, mode: 'installment', months: 4, requestedDownPayment: '20.00',
        quote: { sellingPrice: '100.00', minimumDownPayment: '10.00', downPayment: '20.00', balance: '80.00', installments } }, 'a');
    assert.deepEqual(draft.schedule, installments);
    assert.equal(draft.form.mode, 'installment');
    assert.equal(draft.form.months, '4');
    assert.equal(draft.form.downPayment, '20.00');
});
