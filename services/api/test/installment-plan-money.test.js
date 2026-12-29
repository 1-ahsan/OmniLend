import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import InstallmentPlan from "../src/modules/product-installment/domain/entities/InstallmentPlan.js";
import { createInstallmentPlanBodyParser } from "../src/modules/product-installment/presentation/routers/InstallmentPlanRouter.js";
import { parseMoney, multiply } from "../src/shared/money.js";

const terms = { name: "Existing", baseAmount: "24000", monthlyInstallment: "2100.50", noOfInstallments: 12 };

test("plan amounts retain exact cents, historical independent terms and numeric clients", () => {
    for (const [input, expected] of [["0000000001.2", "1.20"], ["0.01", "0.01"],
        ["9999999999.99", "9999999999.99"], [9999999999.99, "9999999999.99"], [1, "1.00"], [0.29, "0.29"]]) {
        assert.equal(InstallmentPlan.amount(input), expected);
    }
    const plan = new InstallmentPlan(terms);
    assert.equal(plan.baseAmount, "24000.00");
    assert.equal(multiply(parseMoney(plan.monthlyInstallment, 12), plan.noOfInstallments, 14), 2520600n);
    assert.deepEqual(new InstallmentPlan(plan), plan);
});

test("both plan amounts reject malformed input, sub-paisa precision, zero and overflow", () => {
    for (const field of ["baseAmount", "monthlyInstallment"]) {
        for (const input of [null, undefined, {}, [], true, 1n, NaN, Infinity, 0, -1, "0.00", "", " 1", "1\n",
            "+2", "1.", ".01", "1e2", "1,000", "0.001", "1.000", 0.001, "9999999999.9900001",
            "00000000001", "10000000000.00", 1e10]) {
            assert.throws(() => new InstallmentPlan({ ...terms, [field]: input }), RangeError);
        }
    }
});

test("PI-03 preserves original numeric tokens only for plan POST and PUT", async t => {
    const app = express();
    app.use("/api", createInstallmentPlanBodyParser());
    app.use(express.json());
    app.use((req, res) => res.json(req.body));
    const server = app.listen(0, "127.0.0.1");
    t.after(() => server.close());
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port + "/api";
    const body = '{"baseAmount":9999999999.9900001,"monthlyInstallment":1.000,"noOfInstallments":12}';
    assert.equal(JSON.parse(body).baseAmount, 9999999999.99);
    for (const [method, path, scoped] of [["POST", "/product/1/installment-plans", true],
        ["PUT", "/installment-plans/1", true], ["POST", "/other", false],
        ["PATCH", "/installment-plans/1/approve", false]]) {
        const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json" }, body });
        const parsed = await res.json();
        if (!scoped) {
            assert.deepEqual(parsed, JSON.parse(body));
            continue;
        }
        assert.equal(parsed.noOfInstallments, 12);
        assert.equal(parsed.baseAmount, "9999999999.9900001");
        assert.equal(parsed.monthlyInstallment, "1.000");
        assert.throws(() => InstallmentPlan.amount(parsed.baseAmount), RangeError);
        assert.throws(() => InstallmentPlan.amount(parsed.monthlyInstallment), RangeError);
    }
});
