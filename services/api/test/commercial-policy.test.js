import test from "node:test";
import assert from "node:assert/strict";
import { commercialPolicy } from "../src/modules/organization-policies/domain/entities/CommercialPolicy.js";

test("commercial rates require explicit precise percentages without rounding", () => {
    const input = { minimumCashMarkupPercent: 0, minimumInstallmentMarkupPercent: "122.49", minimumDownPaymentPercent: 100 };
    const validate = body => commercialPolicy("commercial-pricing", body);
    assert.deepEqual(validate(input), { ...input, minimumCashMarkupPercent: "0.00", minimumDownPaymentPercent: "100.00" });
    for (const key of Object.keys(input)) {
        for (const value of [null, false, "", "1e2", -1, "1.999", 0.001, Infinity, "10000000000", [], {}])
            assert.throws(() => validate({ ...input, [key]: value }), { statusCode: 400 });
        const partial = { ...input };
        delete partial[key];
        assert.throws(() => validate(partial), { statusCode: 400 });
    }
    assert.throws(() => validate({ ...input, minimumDownPaymentPercent: "100.01" }), { statusCode: 400 });
});

test("duration accepts an inclusive positive integer range only", () => {
    const validate = (minimumMonths, maximumMonths) =>
        commercialPolicy("installment-duration", { minimumMonths, maximumMonths });
    assert.equal(validate(1,1).maximumMonths, 1);
    for (const pair of [[0,12],[12,11],[-2,3],[1,2147483648],[1,2.5],["1",2],[1,null]])
        assert.throws(() => validate(...pair), { statusCode: 400 });
});

test("each percentage accepts its inclusive endpoints and rejects excess scale and range", () => {
    const base = { minimumCashMarkupPercent: 0, minimumInstallmentMarkupPercent: 0, minimumDownPaymentPercent: 0 };
    for (const key of Object.keys(base)) {
        const maximum = key === "minimumDownPaymentPercent" ? 100 : 1000;
        const validate = value => commercialPolicy("commercial-pricing", { ...base, [key]:value })[key];
        for (const value of [0,"0.00","0.01",maximum,maximum+".00",(maximum-1)+".99"])
            assert.equal(validate(value), String(value).includes(".") ? value : value+".00");
        for (const value of ["-0.01","0.000","1.230",maximum+".001",maximum+".01",maximum+1,maximum+0.01])
            assert.throws(() => validate(value), {statusCode:400});
    }
});
