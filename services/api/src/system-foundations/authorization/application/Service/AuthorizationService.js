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

    // Tenant business writes only. Call before mutation on the same Unit of Work client.
    async authorizeWrite(actor, permission, client) {
        return this.#authorizeWrite(actor, permission, client, false);
    }

    async authorizePlatformWrite(actor, permission, client) {
        return this.#authorizeWrite(actor, permission, client, true);
    }

    async #authorizeWrite(actor, permission, client, platform) {
        if (client?.getTransactionStatus?.() !== "T" || typeof client.query !== "function") {
            throw new Error("Write authorization requires an active transaction");
        }
        if (typeof permission !== "string" || !permission.trim()) throw new TypeError("Permission required");

        const invalid = () => Object.assign(new Error("Invalid or expired access token."), { statusCode: 401 });
        if (!actor?.id || !actor.role || !actor.accountType ||
            actor.employeeId === undefined || actor.branchId === undefined ||
            actor.mustChangePassword !== false || !Number.isInteger(actor.token_version) ||
            !Number.isFinite(actor.exp) || actor.exp <= Date.now() / 1000) throw invalid();

        if (platform) {
            if (actor.accountType !== "platform_admin" || actor.role !== "SUPER_ADMIN" ||
                actor.tenantId !== null || actor.employeeId !== null || actor.branchId !== null ||
                !await this.roleRepository.lockPlatformScope(actor, client)) throw invalid();
        } else if (!actor.tenantId || actor.accountType === "platform_admin" ||
            !await this.roleRepository.lockWriteScope(actor, client)) throw invalid();
        const grants = await this.roleRepository.findPermissionsByUserId(actor.id, client, permission);
        if (!await this.roleRepository.isCurrentSession(actor, client)) {
            const cash = ["cash_handover:cancel","payment:record","payment:confirm"].includes(permission);
            if (platform || !cash || actor.role !== "DATA_OPERATOR" ||
                !await this.roleRepository.isCurrentSession(actor, client, true)) throw invalid();
            if (permission !== "cash_handover:cancel") {
                throw Object.assign(new Error("Operator transfer is due. New cash posting is blocked."), {statusCode:409});
            }
        }
        if (actor.exp <= Date.now() / 1000) throw invalid();
        if (!grants.includes(permission)) {
            throw Object.assign(new Error("You don't have permission"), { statusCode: 403 });
        }
        return true;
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
