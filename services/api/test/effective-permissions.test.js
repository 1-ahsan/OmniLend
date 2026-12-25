import test from "node:test";
import assert from "node:assert/strict";
import { AuthorizationService } from "../src/system-foundations/authorization/application/Service/AuthorizationService.js";

test("permission codes are unique and sorted, and lookup errors propagate", async () => {
    const service = new AuthorizationService({
        async findPermissionsByUserId(id) {
            if (id === "failed") throw new Error("lookup failed");
            return ["product:view", "product:create", "product:view"];
        }
    });
    assert.deepEqual(await service.getEffectivePermissions("ok"), ["product:create", "product:view"]);
    await assert.rejects(service.getEffectivePermissions("failed"), /lookup failed/);
});
