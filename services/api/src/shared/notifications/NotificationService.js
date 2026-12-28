import Notification from "./domain/Notification.js";

export default class NotificationService {
    constructor(repository, unitOfWork, authorizationService) {
        this.authorizationService = authorizationService;
        this.repository = repository;
        this.unitOfWork = unitOfWork;
    }

    async updateReadState(user, change) {
        return this.unitOfWork.execute(async client => {
            if (user.accountType === "platform_admin") {
                await this.authorizationService.authorizePlatformWrite(user, "notification:own", client);
            } else {
                await this.authorizationService.authorizeWrite(user, "notification:own", client);
            }
            return change(this.repository, client);
        });
    }

    async notify(data, client) {
        const rows = await this.notifyMany({ ...data, recipientUserIds: [data.recipientUserId] }, client);
        return rows[0] ?? null;
    }

    async notifyMany(data, client) {
        const notification = new Notification(data);
        const insert = transaction => this.repository.createMany(notification, transaction);
        return client ? insert(client) : this.unitOfWork.execute(insert);
    }
}
