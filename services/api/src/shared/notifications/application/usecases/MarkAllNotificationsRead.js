import { validateScope } from "../../domain/Notification.js";

export default class MarkAllNotificationsRead {
    constructor(service) {
        this.service = service;
    }

    async execute(user) {
        validateScope(user);
        return this.service.updateReadState(user, async (repository, client) => ({
            updated: await repository.markAllRead(user, client)
        }));
    }
}
