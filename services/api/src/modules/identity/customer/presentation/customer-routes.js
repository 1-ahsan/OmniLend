import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export function createCustomerRoutes(controller) {
    const router = Router();
    router.get("/:id",authorize("customer:view"),controller.get);
    return router;
}
