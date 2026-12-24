import { check } from "../../domain/Person.js";

export class GetPersonRelationships {
    constructor(repository,customers,guarantors) {
        this.repository = repository;
        this.customers = customers;
        this.guarantors = guarantors;
    }

    async execute(actor,id,{view,history}) {
        check(await this.repository.find(actor.tenantId,{id}),404,"Person not found");
        const customer = await this.customers.find(actor.tenantId,{personId:id});
        const data = {personId:id,customer:customer ? {id:customer.id,establishedAt:customer.establishedAt} : null};
        if (view) {
            const guarantor = await this.guarantors.find(actor.tenantId,id);
            data.guarantor = guarantor ?? null;
            if (guarantor && history) guarantor.participations = await this.guarantors.history(actor,id);
        }
        return data;
    }
}
