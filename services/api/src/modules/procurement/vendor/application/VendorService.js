import { check } from "../domain/vendor.js";

export class VendorService {
    constructor(dependencies) {
        Object.assign(this, dependencies);
    }

    async #authorize(actor, operation, client, writing = false) {
        check(actor?.id && actor.tenantId && (["OWNER", "MANAGER"].includes(actor.role)
            || (operation === "view" && actor.role === "DATA_OPERATOR")), 403, "Vendor access denied");
        const permission = "vendor:" + operation;
        if (writing) return this.authorizationService.authorizeWrite(actor, permission, client);
        check(await this.repository.allowed(actor, permission, client), 403, "Vendor access denied");
    }

    async search(actor, filters) {
        await this.#authorize(actor, "view");
        return this.searchVendors.execute(actor, filters);
    }

    async get(actor, id) {
        await this.#authorize(actor, "view");
        return this.getVendor.execute(actor, id);
    }

    // Purchase callers must already hold tenant FOR UPDATE then branch FOR SHARE on this client.
    async forSettlement(actor, id, client, lock = true) {
        check(client, 400, "Transaction required");
        await this.#authorize(actor, "view", client, lock);
        return this.getVendor.execute(actor, id, client, lock ? "share" : undefined);
    }

    async forNewPurchase(actor, id, client) {
        check(client, 400, "Transaction required");
        await this.#authorize(actor, "view", client, true);
        const vendor = await this.getVendor.execute(actor, id, client, "share");
        check(vendor.isActive, 409, "Vendor is inactive");
        return vendor;
    }

    create(actor, input, client) {
        return this.#mutate(actor, null, "create", "created",
            tx => this.createVendor.execute(actor, input, tx), client);
    }

    update(actor, id, input) {
        return this.#mutate(actor, id, "update", "updated",
            (tx, vendor) => this.updateVendor.execute(actor, vendor, input, tx));
    }

    changeStatus(actor, id, active, body) {
        check(body === undefined || (body && typeof body === "object" && !Array.isArray(body)
            && !Object.keys(body).length), 400, "Status changes take no fields");
        return this.#mutate(actor, id, active ? "reactivate" : "deactivate",
            active ? "reactivated" : "deactivated",
            (tx, vendor) => this.status.execute(actor, vendor, active, tx));
    }

    async #mutate(actor, id, operation, action, change, client) {
        check(actor?.tenantId, 403, "Tenant required");
        const run = async tx => {
            // Re-locking a tenant already locked by the caller does not acquire another row.
            const tenant = await this.lockTenantForUpdate(actor.tenantId, tx);
            check(tenant && !tenant.deleted_at && ["active", "trial"].includes(tenant.status),
                403, "Tenant unavailable");
            await this.#authorize(actor, operation, tx, true);
            const oldValues = operation === "create" ? null : await this.getVendor.execute(actor, id, tx, "update");
            const newValues = await change(tx, oldValues);
            await this.audit.log({
                tenantId: actor.tenantId, userId: actor.id, branchId: actor.branchId ?? null,
                entityType: "vendor", entityId: newValues.id, action: "vendor." + action, oldValues, newValues
            }, tx);
            return newValues;
        };
        return client ? run(client) : this.unitOfWork.execute(run);
    }
}
