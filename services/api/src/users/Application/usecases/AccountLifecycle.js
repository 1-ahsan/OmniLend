function requireState(ok, statusCode, message) {
    if (!ok) throw Object.assign(new Error(message), { statusCode });
}

export default class AccountLifecycle {
    constructor(repository, createUser, passwords, temporary, events, policies, unitOfWork) {
        Object.assign(this, { repository, createUser, passwords, temporary, events, policies, unitOfWork });
    }

    async execute(actor, employeeId, action, email, client) {
        if (!client) return this.unitOfWork.execute(tx => this.execute(actor, employeeId, action, email, tx));
        requireState(actor?.tenantId && !actor.mustChangePassword, 403, "Access denied");
        await this.policies.lockTenant(actor.tenantId, client);
        const employee = await this.repository.authorizedEmployee(actor, employeeId, action, client);
        requireState(employee, 403, "Account operation denied");
        const manager = employee.role === "manager";
        const branch = employee.branch_id;
        if (action !== "deactivate") {
            requireState(employee.employment_status === "active", 409, "Active employment required");
            if (branch) await this.policies.getApplicableManagerLimit(actor.tenantId, branch, client);
        }

        if (action === "create") {
            const previous = await this.repository.accountForEmployee(actor.tenantId,employeeId,client);
            if (previous) {
                requireState(!previous.deleted_at && previous.status === "inactive",409,"Account unavailable");
                const role = manager ? "MANAGER" : "DATA_OPERATOR";
                const restored = await this.repository.changeLoginRole(actor.tenantId,employeeId,role,email,client);
                requireState(restored?.role_id,409,"Account role unavailable");
                await this.events.record(actor, restored.id, "restored", branch, { status: previous.status },
                    { employeeId, role }, client);
                return this.issue(actor, { employeeId,roleName: manager ? "manager" : role }, restored, branch, client);
            }
        }
        const account = await this.repository.linkedAccount(employee, client);
        if (action === "create" || action === "reset-password") {
            const creating = action === "create";
            requireState(creating ? !account : account?.status === "active", 409, "Account unavailable");
            return this.issue(actor, { tenantId: actor.tenantId, employeeId, email,
                roleName: manager ? "manager" : "DATA_OPERATOR" }, account, branch, client);
        }

        if (!account && action==="deactivate" && !await this.repository.accountForEmployee(actor.tenantId,employeeId,client)) return;
        requireState(account, 409, "Account unavailable");
        if (action === "invalidate-sessions") {
            await this.repository.invalidateSessions(actor.tenantId, employeeId, client);
            await this.events.record(actor, account.id, "sessions_revoked", branch, null,
                { employeeId }, client, manager);
            return;
        }
        if (action === "deactivate" && account.status !== "active") return;
        requireState(account.status !== "locked", 409, "Account unavailable");
        const active = action === "reactivate";
        requireState(active || action === "deactivate", 403, "Access denied");
        const status = active ? "active" : "inactive";
        requireState(account.status !== status, 409, "Account already " + status);
        if (active && manager) {
            await this.policies.validateManagerCapacity(actor.tenantId, branch, employeeId, client);
            await this.policies.validateManagerSalary(actor.tenantId, employee.salary, null, client);
        }
        await this.repository.setStatus(actor.tenantId, account.id, status, client);
        await this.events.record(actor, account.id, active ? "reactivated" : "deactivated", branch,
            { status: account.status }, { status, employeeId }, client, manager);
        return { employeeId, status };
    }

    async issue(actor, data, existing, branch, client) {
        const temporaryPassword = this.temporary.generate();
        const target = existing ?? await this.createUser.execute({ ...data, password: temporaryPassword }, client);
        const hash = existing ? await this.passwords.hashPassword(temporaryPassword) : null;
        const expires = await this.repository.setTemporary(actor.tenantId, target.id, hash, this.temporary.hours, client);
        requireState(expires, 409, "Account unavailable");
        await this.events.record(actor, target.id, existing ? "password_reset" : "created", branch,
            null, { employeeId: data.employeeId ?? null, role: data.roleName, mustChangePassword: true },
            client, data.roleName === "manager");
        return { temporaryPassword, temporaryPasswordExpiresAt: expires, mustChangePassword: true };
    }
}
