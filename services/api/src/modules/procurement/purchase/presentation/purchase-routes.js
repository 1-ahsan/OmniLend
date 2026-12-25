import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export function createPurchaseRoutes(handle) {
    const router=Router();
    router.get("/",authorize("purchase:view"),handle("read"));
    router.get("/:id",authorize("purchase:view"),handle("read"));
    router.get("/:id/corrections",authorize("purchase:view"),handle("read",true));
    router.post("/",authorize("purchase:create"),handle("create"));
    router.patch("/:id",authorize("purchase:update"),handle("update"));
    router.post("/:id/submit",authorize("purchase:create"),handle("submit"));
    router.post("/:id/approve",authorize("purchase:approve"),handle("approve"));
    router.post("/:id/reject",authorize("purchase:reject"),handle("reject"));
    router.post("/:id/corrections",authorize("purchase:correct"),handle("correct"));
    return router;
}
