import { validateScope } from "../../domain/Notification.js";

export default class MarkAllNotificationsRead {
    constructor(repository) {
        this.repository = repository;
    }

    async execute(user) {
        validateScope(user);
        return { updated: await this.repository.markAllRead(user) };
    }
}
