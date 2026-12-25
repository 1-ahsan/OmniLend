import { check } from "../../domain/Person.js";

export class GetPersonRelationships {
    constructor(repository,customerSummary,guarantorSummary) {
        this.repository = repository;
        this.customerSummary = customerSummary;
        this.guarantorSummary = guarantorSummary;
    }

    async execute(actor,id) {
        check(await this.repository.find(actor.tenantId,{id}),404,"Person not found");
        const customer = await this.customerSummary(actor,id);
        const data = {personId:id,customer};
        const guarantor = await this.guarantorSummary(actor,id,true);
        if (guarantor !== undefined) data.guarantor = guarantor;
        return data;
    }
}
