import { validateVendor } from "../domain/vendor.js";

export class UpdateVendor {
    constructor(repository) {
        this.repository = repository;
    }

    async execute(actor, vendor, input, client) {
        const changes = validateVendor(input, true);
        return this.repository.update(actor.tenantId, vendor.id, changes, client);
    }
}
