
import { Router } from "express";
import {authenticate} from "../../../security/authentication/index.js"
import { authorize } from "../../../security/authorization/index.js";

export const createManagerRoutes = (managerController) => {

    const router = Router();

    router.use(authenticate);

    // Create Manager
    router.post(
        "/",
        authorize("manager:create"),
        managerController.create
    );

    // Get All Managers
    router.get(
        "/",
        // requirePermission("manager:view"),
        managerController.getAll
    );

    // Get Manager By ID
    router.get(
        "/:id",
        // requirePermission("manager:view"),
        managerController.getById
    );

    // Update Manager
    router.put(
        "/:id",
        authorize("manager:update"),
        managerController.update
    );

    // Permanently Delete Manager
    router.delete(
        "/:id",
        // requirePermission("manager:delete"),
        managerController.delete
    );

    return router;
};
