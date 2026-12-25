import { check,uuid } from "../../../person/domain/Person.js";

export class GetCustomerById {
    constructor(repository,persons) {
        this.repository = repository;
        this.persons = persons;
    }

    async execute(actor,id) {
        const row = await this.repository.find(actor.tenantId,{id:uuid(id)});
        check(row,404,"Customer not found");
        return {id:row.id,establishedAt:row.establishedAt,person:await this.persons.get(actor,row.personId)};
    }
}
