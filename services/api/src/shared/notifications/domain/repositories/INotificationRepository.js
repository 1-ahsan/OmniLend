export default class INotificationRepository {
    async createMany(notification, client) { throw new Error("Implement createMany"); }
    async list(scope, options) { throw new Error("Implement list"); }
    async unreadCount(scope) { throw new Error("Implement unreadCount"); }
    async markRead(scope, id, client) { throw new Error("Implement markRead"); }
    async markAllRead(scope, client) { throw new Error("Implement markAllRead"); }
}
