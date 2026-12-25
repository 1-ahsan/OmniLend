export class AuthorizationService {

    constructor(roleRepository) {
        this.roleRepository = roleRepository;
    }

    async getEffectivePermissions(userId, client) {
        const codes = await this.roleRepository.findPermissionsByUserId(userId, client);
        return [...new Set(codes)].sort();
    }

    async hasPermission(userId, requiredPermission) {
        const permissions = await this.getEffectivePermissions(userId);

        return permissions.includes(requiredPermission);
    }

    async authorize(userId, requiredPermission) {

        const allowed = await this.hasPermission(
            userId,
            requiredPermission
        );

        if (!allowed) {
            throw new Error("Permission denied");
        }

        return true;
    }
}