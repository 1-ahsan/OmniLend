export class IRoleRepository {

    async lockPlatformScope(actor, client) {
        throw new Error("Not implemented");
    }

    async lockWriteScope(actor, client) {
        throw new Error("Not implemented");
    }

    async isCurrentSession(actor, client) {
        throw new Error("Not implemented");
    }

    async findPermissionsByUserId(userId, client, lockPermission) {
        throw new Error("Not implemented");
    }
}
