import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import app from "../src/app.js";

test("IMS preflights permit idempotent POST requests", async (t) => {
    const server = app.listen(0, "127.0.0.1");
    t.after(() => new Promise(resolve => server.close(resolve)));
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const origin = "http://localhost:4272";
    const headers = ["authorization", "content-type", "idempotency-key"];

    for (const path of ["purchases", "vendor-payments", "purchase-returns", "stock-transfers"]) {
        await t.test(path, async () => {
            const response = await fetch(`${base}/${path}`, {
                method: "OPTIONS",
                headers: {
                    Origin: origin,
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": headers.join(", "),
                },
            });
            assert.equal(response.status, 204);
            assert.equal(response.headers.get("access-control-allow-origin"), origin);
            assert.match(response.headers.get("access-control-allow-methods"), /\bPOST\b/);
            const allowed = response.headers.get("access-control-allow-headers");
            assert.deepEqual(allowed.toLowerCase().split(/,\s*/).sort(), headers);
        });
    }
});
