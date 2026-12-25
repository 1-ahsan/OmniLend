import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export function createVendorRoutes(controller) {
    const router = Router();
    router.post("/", authorize("vendor:create"), controller.create);
    router.get("/", authorize("vendor:view"), controller.search);
    router.get("/:id", authorize("vendor:view"), controller.get);
    router.put("/:id", authorize("vendor:update"), controller.update);
    router.patch("/:id/deactivate", authorize("vendor:deactivate"), controller.status(false));
    router.patch("/:id/reactivate", authorize("vendor:reactivate"), controller.status(true));
    return router;
}
