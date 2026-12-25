import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export function createInventoryRoutes(controller) {
    const router = Router();
    router.use(authorize("inventory:view"));
    router.get("/", controller.summary);
    router.get("/units", controller.units);
    router.get("/units/:id", controller.detail);
    router.get("/units/:id/movements", controller.history);
    router.get("/movements", controller.movements);
    return router;
}
