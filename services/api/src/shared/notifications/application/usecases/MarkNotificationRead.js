import { validateScope, validId } from "../../domain/Notification.js";

export default class MarkNotificationRead {
    constructor(repository) {
        this.repository = repository;
    }

    async execute(user, id) {
        validateScope(user);
        const row = await this.repository.markRead(user, validId(id));
        if (!row) throw Object.assign(new Error("Notification not found"), { statusCode: 404 });
        return row;
    }
}
