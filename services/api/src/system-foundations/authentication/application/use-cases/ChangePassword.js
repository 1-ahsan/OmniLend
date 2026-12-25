export class ChangePassword {
    constructor(repository, passwords, tokens, unitOfWork, events, authorizationService) {
        this.repository = repository;
        this.passwords = passwords;
        this.tokens = tokens;
        this.unitOfWork = unitOfWork;
        this.events = events;
        this.authorizationService = authorizationService;
    }

    async execute(actor, { currentPassword, newPassword } = {}) {
        if (typeof newPassword !== "string" || newPassword.length < 12 ||
            Buffer.byteLength(newPassword) > 72 || !/\p{L}/u.test(newPassword) || !/[\p{N}\p{P}\p{S}]/u.test(newPassword)) {
            throw Object.assign(new Error("Use at least 12 characters with letters and a digit or symbol, up to 72 bytes."),
                { statusCode: 400 });
        }
        const denied = () => Object.assign(new Error("Invalid credentials"), { statusCode: 401 });
        return this.unitOfWork.execute(async client => {
            const user = await this.repository.session(actor, client, true);
            if (!user || user.mustChangePassword !== actor.mustChangePassword) throw denied();
            if (!user.mustChangePassword && (typeof currentPassword !== "string" ||
                Buffer.byteLength(currentPassword) > 72 ||
                !await this.passwords.comparePassword(currentPassword, user.passwordHash))) throw denied();
            if (await this.passwords.comparePassword(newPassword, user.passwordHash)) {
                throw Object.assign(new Error("Choose a different password"), { statusCode: 400 });
            }
            const hash = await this.passwords.hashPassword(newPassword);
            const version = await this.repository.changePassword(user, hash, client);
            if (version == null) throw denied();
            const action = user.mustChangePassword ? "password_replaced" : "password_changed";
            await this.events.record(actor, user.id, action, user.branchId, null, null, client,
                user.accountType === "tenant_manager");
            user.tokenVersion = version;
            user.mustChangePassword = false;
            const permissions = await this.authorizationService.getEffectivePermissions(user.id, client);
            return { ...this.tokens.credentials(user), permissions };
        });
    }
}
