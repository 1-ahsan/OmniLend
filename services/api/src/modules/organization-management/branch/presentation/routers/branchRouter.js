import { Router } from "express";
import { authenticate } from "../../../../../system-foundations/authentication/index.js";
import { authorize } from "../../../../../system-foundations/authorization/index.js";

export function createTenantRoutes(controller) {
    const router = Router();
    router.use(authenticate, (req, res, next) => {
        if (!req.user.tenantId || req.user.accountType !== "tenant_owner") {
            return next(Object.assign(new Error("Branch management access denied"), { statusCode: 403 }));
        }
        next();
    });
    router.param("id", (req, res, next, id) => {
        if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) {
            return next(Object.assign(new Error("Invalid branch ID"), { statusCode: 400 }));
        }
        next();
    });

    router.get("/overview", authorize("branch:view"), controller.getOverview);
    router.post("/", authorize("branch:create"), controller.create);
    router.get("/", authorize("branch:view"), controller.getAll);
    router.get("/:id", authorize("branch:view"), controller.getById);
    router.put("/:id", authorize("branch:update"), controller.update);
    router.patch("/:id/:status", authorize("branch:update"), controller.changeStatus);
    router.delete("/:id", authorize("branch:delete"), controller.delete);
    return router;
}
