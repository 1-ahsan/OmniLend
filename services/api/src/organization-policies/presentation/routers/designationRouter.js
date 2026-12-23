import { Router } from "express";

export function createDesignationRouter(controller, authorize) {
    const router = Router();
    router.get("/", authorize("designation:view"), controller.list);
    router.get("/:id", authorize("designation:view"), controller.getById);
    router.post("/", authorize("designation:create"), controller.create);
    router.put("/:id", authorize("designation:update"), controller.update);
    router.patch("/:id/deactivate", authorize("designation:deactivate"), controller.deactivate);
    router.patch("/:id/reactivate", authorize("designation:reactivate"), controller.reactivate);
    return router;
}
