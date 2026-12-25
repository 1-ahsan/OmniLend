import {Router} from "express";
import {authorize} from "../../../../system-foundations/authorization/index.js";

export function createPurchaseReturnRoutes(handle) {
    const router=Router();
    router.get("/",authorize("purchase_return:view"),handle("read"));
    router.get("/eligible-units",authorize("purchase_return:view"),handle("eligible"));
    router.get("/:id",authorize("purchase_return:view"),handle("read"));
    router.get("/:id/history",authorize("purchase_return:history"),handle("history"));
    router.get("/:id/reconciliation",authorize("purchase_return:history"),handle("reconciliation"));
    router.post("/",authorize("purchase_return:create"),handle("create"));
    router.patch("/:id",authorize("purchase_return:update"),handle("update"));
    router.post("/:id/submit",authorize("purchase_return:create"),handle("submit"));
    router.post("/:id/approve",authorize("purchase_return:approve"),handle("approve"));
    router.post("/:id/reject",authorize("purchase_return:reject"),handle("reject"));
    return router;
}
