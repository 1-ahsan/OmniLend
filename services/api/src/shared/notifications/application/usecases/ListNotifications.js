import { validateScope, requireValid } from "../../domain/Notification.js";

export default class ListNotifications {
    constructor(repository) {
        this.repository = repository;
    }

    async execute(user, query) {
        validateScope(user);
        const { page = "1", limit = "20", unread } = query;
        requireValid([page, limit].every(value => typeof value === "string" && /^[1-9]\d{0,8}$/.test(value))
            && Number(limit) <= 100 && [undefined, "true", "false"].includes(unread));
        const options = {
            limit: Number(limit), offset: (Number(page) - 1) * Number(limit),
            unread: unread === undefined ? null : unread === "true"
        };
        const items = await this.repository.list(user, options);
        return { items, page: Number(page), limit: options.limit };
    }
}
