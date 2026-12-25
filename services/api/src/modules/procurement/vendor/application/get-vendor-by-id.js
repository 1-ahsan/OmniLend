import { check, validateId } from "../domain/vendor.js";

export class GetVendorById {
    constructor(repository) {
        this.repository = repository;
    }

    async execute(actor, id, client, lock) {
        validateId(id);
        const vendor = await this.repository.find(actor.tenantId, id, client, lock);
        check(vendor, 404, "Vendor not found");
        return vendor;
    }
}
