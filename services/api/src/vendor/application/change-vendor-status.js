import { check } from "../domain/vendor.js";

export class ChangeVendorStatus {
    constructor(repository) {
        this.repository = repository;
    }

    async execute(actor, vendor, isActive, client) {
        check(vendor.isActive !== isActive, 409, "Vendor already has this status");
        return this.repository.update(actor.tenantId, vendor.id, { isActive }, client);
    }
}
