import Notification from "./domain/Notification.js";

export default class NotificationService {
    constructor(repository, unitOfWork) {
        this.repository = repository;
        this.unitOfWork = unitOfWork;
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
