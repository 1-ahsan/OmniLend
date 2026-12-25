import { fields,masked,normalizeCnic } from "../../domain/Person.js";

export class LookupPerson {
    constructor(repository) { this.repository = repository; }

    async execute(actor,input,keys) {
        fields(input,["cnic"]);
        const lookup = keys.lookup(actor.tenantId,normalizeCnic(input.cnic));
        await this.repository.checkKeys(keys.checks());
        const row = await this.repository.find(actor.tenantId,{lookup});
        if (!row) return null;
        keys.open(actor.tenantId,row);
        return masked(row);
    }
}
