import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PurchaseService } from "../src/modules/procurement/purchase/application/services/PurchaseService.js";
import { VendorPaymentService } from "../src/modules/procurement/vendor-ledger/application/services/VendorPaymentService.js";
import { PurchaseReturnService } from "../src/modules/procurement/purchase-return/application/services/PurchaseReturnService.js";
import { StockTransferService } from "../src/modules/inventory/stock-transfer/application/services/StockTransferService.js";

const manager = { role:"MANAGER", tenantId:randomUUID(), id:randomUUID(), branchId:randomUUID(), employeeId:randomUUID() };
const operator = { ...manager, role:"DATA_OPERATOR" };
const owner = { ...manager, role:"OWNER", branchId:null, employeeId:null };
const decisions = { approve:manager, reject:manager };

for (const [Service, domain, actions] of [
    [PurchaseService, "purchase", { update:operator, submit:operator, ...decisions, correct:owner }],
    [VendorPaymentService, "vendor_payment", { update:operator, submit:operator, ...decisions, allocate:manager, correct:owner }],
    [PurchaseReturnService, "purchase_return", { update:operator, submit:operator, ...decisions }],
    [StockTransferService, "stock_transfer", { ...decisions, cancel:manager, dispatch:manager, receive:manager, resolve:owner }]
]) {
    test(domain + " checks each document action on the original transaction before locking the document", async () => {
        for (const [action, actor] of Object.entries(actions)) {
            const client = {};
            const order = [];
            const repo = {
                async lockBranch() { order.push("scope"); },
                async lockTenant() { order.push("tenant"); },
                async branches() { return { source:manager.branchId, destination:randomUUID() }; },
                async lockBranches() { order.push("scope"); }
            };
            const denial = new Error("Denied");
            const service = new Service({
                work: { execute: fn => fn(client) },
                repository: () => repo, access: () => repo,
                authorizationService: { async authorizeWrite(user, permission, tx) {
                    assert.equal(user, actor);
                    assert.equal(tx, client);
                    const suffix = action==="submit" && domain!=="vendor_payment" ? "create" : action;
                    assert.equal(permission, domain + ":" + suffix);
                    order.push("guard");
                    throw denial;
                } }
            });
            await assert.rejects(service.execute(action, actor, { id:randomUUID(), body:{version:1}, key:randomUUID() }),
                error => error === denial);
            assert.deepEqual(order, domain==="stock_transfer" ? ["tenant","scope","guard"] : ["scope","guard"]);
        }
    });
}
