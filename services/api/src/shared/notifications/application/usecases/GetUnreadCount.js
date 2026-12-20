import { validateScope } from "../../domain/Notification.js";

export default class GetUnreadCount {
    constructor(repository) {
        this.repository = repository;
    }

    async execute(user) {
        validateScope(user);
        return { unreadCount: await this.repository.unreadCount(user) };
    }
}
