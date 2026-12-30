import { Router } from "express";
import { pool } from "../../config/database.js";
import { PostgresUnitOfWork } from "../../config/PostgresUnitOfWork.js";
import { authorizationService } from "../../system-foundations/authorization/index.js";
import { PostgresRoleRepository } from "../../system-foundations/authorization/infrastructure/Repositories/PostgresRoleRepository.js";
import { GetDashboard } from "./application/GetDashboard.js";
import { PostgresDashboardRepository } from "./infrastructure/PostgresDashboardRepository.js";
import { DashboardController } from "./presentation/DashboardController.js";

export function createDashboardRoutes({ getDashboardFinancials, database = pool } = {}) {
    if (typeof getDashboardFinancials !== "function") throw new TypeError("Dashboard financial provider required");
    const controller = new DashboardController(new GetDashboard({
        unitOfWork: new PostgresUnitOfWork(database),
        sessions: new PostgresRoleRepository(),
        authorization: authorizationService,
        repository: new PostgresDashboardRepository(),
        getDashboardFinancials
    }));
    const router = Router();
    router.get("/", controller.get);
    return router;
}
