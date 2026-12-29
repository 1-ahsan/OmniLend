import { pool } from "../../config/database.js";
import { PostgresUnitOfWork } from "../../config/PostgresUnitOfWork.js";
import { authorize, authorizationService } from "../../system-foundations/authorization/index.js";
import PostgresNotificationRepository from "./infrastructure/repositories/PostgresNotificationRepository.js";
import NotificationService from "./NotificationService.js";
import NotificationController from "./presentation/controllers/NotificationController.js";
import { createNotificationRouter } from "./presentation/routers/notificationRouter.js";
import ListNotifications from "./application/usecases/ListNotifications.js";
import GetUnreadCount from "./application/usecases/GetUnreadCount.js";
import MarkNotificationRead from "./application/usecases/MarkNotificationRead.js";
import MarkAllNotificationsRead from "./application/usecases/MarkAllNotificationsRead.js";

const repository = new PostgresNotificationRepository(pool);
export const notificationService = new NotificationService(repository, new PostgresUnitOfWork(pool), authorizationService);

const controller = new NotificationController(
    new ListNotifications(repository),
    new GetUnreadCount(repository),
    new MarkNotificationRead(notificationService),
    new MarkAllNotificationsRead(notificationService)
);
export const notificationRouter = createNotificationRouter(controller, authorize);
