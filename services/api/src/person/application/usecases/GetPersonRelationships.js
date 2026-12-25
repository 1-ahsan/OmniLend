import { check } from "../../domain/Person.js";

export class GetPersonRelationships {
    constructor(repository,customers) {
        this.repository = repository;
        this.customers = customers;
    }

    async execute(actor,id) {
        check(await this.repository.find(actor.tenantId,{id}),404,"Person not found");
        const customer = await this.customers.find(actor.tenantId,{personId:id});
        return {personId:id,customer:customer ? {id:customer.id,establishedAt:customer.establishedAt} : null};
    }
}
