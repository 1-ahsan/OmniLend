import { Router } from "express";

export function createBonusPolicyRouter(controller, authorize) {
    const router = Router();
    const view = authorize("bonus-policy:view");
    const manage = authorize("bonus-policy:manage");
    router.get("/", view, controller.list);
    router.get("/applicable/:designationId", view, controller.applicable);
    router.get("/effective", view, controller.effective);
    router.patch("/:id/reset", manage, controller.reset);
    router.get("/:id", view, controller.get);
    router.post("/", manage, controller.create);
    router.put("/:id", manage, controller.update);
    router.patch("/:id/discontinue", manage, controller.discontinue);
    return router;
}
