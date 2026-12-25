
import { Router } from "express";

import { authenticate } from "../../../../system-foundations/authentication/index.js";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export function createProductRoutes(controller) {

    const router = Router();

    router.use(authenticate);

    // Create product
    router.post(
        "/",
        authorize("product:create"),
        controller.create
    );
    router.get(
        "/:id",
        authorize("product:view"),
        controller.getById
    );

    router.get(
        "/",
        authorize("product:view"),
        controller.getAll
    );

    router.put(
        "/:id",
        authorize("product:update"),
        controller.update
    );
    router.delete(
        "/:id",
        authorize("product:delete"),
        controller.delete
    )

    return router;
}
