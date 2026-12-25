import { validateVendor } from "../domain/vendor.js";

export class CreateVendor {
    constructor(repository) {
        this.repository = repository;
    }

    async execute(actor, input, client) {
        return this.repository.create(actor, validateVendor(input), client);
    }
}
