import { Router } from "express";

export function createInstallmentPlanRoutes(controller, authenticate, authorize) {
    const router = Router();
    const collection = "/product/:productId/installment-plans";
    const item = "/installment-plans/:id";
    const permission = action => authorize("installment-plan:" + action);

    router.post(collection, authenticate, permission("create"), controller.handle("create"));
    router.get(collection, authenticate, permission("view"), controller.handle("list"));
    router.get("/installment-plans/pending", authenticate, permission("view"), controller.handle("pending"));
    router.get(item, authenticate, permission("view"), controller.handle("view"));
    router.put(item, authenticate, permission("update"), controller.handle("update"));
    router.delete(item, authenticate, permission("delete"), controller.handle("delete"));
    router.patch(item + "/approve", authenticate, permission("approve"), controller.handle("approve"));
    router.patch(item + "/reject", authenticate, permission("reject"), controller.handle("reject"));
    return router;
}
