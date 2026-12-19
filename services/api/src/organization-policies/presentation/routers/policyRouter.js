import { Router } from "express";

export function createPolicyRouter(resource, controller, authorize) {
    const router = Router();
    const view = authorize(resource + ":view");
    const manage = authorize(resource + ":manage");
    router.get("/", view, controller.list);
    router.get("/applicable/:scope", view, controller.applicable);
    if (resource === "salary-policy") router.get("/:id", view, controller.get);
    else router.delete("/:id/override", manage, controller.remove);
    router.post("/", manage, controller.create);
    router.put("/:id", manage, controller.update);
    return router;
}
