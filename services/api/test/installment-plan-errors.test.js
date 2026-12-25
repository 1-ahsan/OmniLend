import assert from "node:assert/strict";
import test from "node:test";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";
import { isPlanDeletionConflict } from "../src/modules/product-installment/infrastructure/installment-plan-errors.js";
import InstallmentPlanController from "../src/modules/product-installment/presentation/controllers/InstallmentPlanController.js";

const conflict = { status: 409, body: { success: false, message: "Plan is in use." } };

async function handle(execute, action = "delete", classify = isPlanDeletionConflict) {
    const controller = new InstallmentPlanController({ execute }, classify);
    const result = {};
    const response = {
        status(status) { result.status = status; return this; },
        json(body) { result.body = body; }
    };
    await controller.handle(action)({ params: {} }, response, error => { result.error = error; });
    return result;
}

test("plan deletion accepts any foreign key constraint and only the exact string code", () => {
    assert.equal(isPlanDeletionConflict("delete", { code: "23503" }), true);
    assert.equal(isPlanDeletionConflict("delete", { code: "23503", constraint: "other" }), true);
    assert.equal(isPlanDeletionConflict("delete", { code: 23503 }), false);
    assert.equal(isPlanDeletionConflict("delete", { code: "23505" }), false);
    assert.equal(isPlanDeletionConflict("update", { code: "23503" }), false);
});

test("plan deletion returns the original success envelope", async () => {
    const data = { id: "plan" };
    assert.deepEqual(await handle(async () => data), { status: 200, body: { success: true, data } });
});

test("plan controller respects the injected classification", async () => {
    const error = new Error();
    const result = await handle(async () => { throw error; }, "delete", (action, original) => {
        assert.equal(action, "delete");
        assert.equal(original, error);
        return true;
    });
    assert.deepEqual(result, conflict);
});

test("plan controller forwards usage precheck, unrelated and unexpected errors unchanged", async () => {
    for (const [action, error] of [
        ["delete", Object.assign(new Error("Plan is in use."), { statusCode: 409 })],
        ["delete", { code: "23505" }],
        ["delete", new Error("unexpected")],
        ["update", { code: "23503" }]
    ]) {
        Object.freeze(error);
        const result = await handle(async () => { throw error; }, action);
        assert.deepEqual(Object.keys(result), ["error"]);
        assert.equal(result.error, error);
    }
});

for (const failure of ["DELETE", "COMMIT"]) {
    test(`plan deletion classifies simulated ${failure} failure after rollback and release`, async () => {
        const events = [];
        const error = Object.freeze({ code: "23503" });
        const client = {
            async query(sql) {
                events.push(sql);
                if (sql === failure) throw error;
            },
            release() { events.push("release"); }
        };
        const unit = new PostgresUnitOfWork({ connect: async () => client });
        const result = await handle(
            () => unit.execute(connection => connection.query("DELETE")),
            "delete",
            (action, original) => {
                events.push("classify");
                assert.equal(original, error);
                return isPlanDeletionConflict(action, original);
            }
        );
        const statements = failure === "DELETE" ? ["DELETE"] : ["DELETE", "COMMIT"];
        assert.deepEqual(events, ["BEGIN", ...statements, "ROLLBACK", "release", "classify"]);
        assert.deepEqual(result, conflict);
    });
}
