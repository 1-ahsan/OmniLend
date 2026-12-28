import { Router } from "express";

export function createParticipationLimitRouter(controller, authorize) {
    return createVersionedPolicyRouter("participation-limit", controller, authorize);
}

export function createVersionedPolicyRouter(resource, controller, authorize) {
    const router = Router();
    const view = authorize(resource + ":view");
    const manage = authorize(resource + ":manage");
    router.get("/effective", view, controller.effective);
    router.get("/", view, controller.history);
    router.post("/", manage, controller.create);
    router.put("/:id", manage, controller.replace);
    return router;
}
