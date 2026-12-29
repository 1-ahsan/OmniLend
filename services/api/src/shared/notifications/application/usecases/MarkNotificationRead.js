import { validateScope, validId } from "../../domain/Notification.js";

export default class MarkNotificationRead {
    constructor(service) {
        this.service = service;
    }

    async execute(user, id) {
        validateScope(user);
        const notificationId = validId(id);
        return this.service.updateReadState(user, async (repository, client) => {
            const row = await repository.markRead(user, notificationId, client);
            if (!row) throw Object.assign(new Error("Notification not found"), { statusCode: 404 });
            return row;
        });
    }
}
