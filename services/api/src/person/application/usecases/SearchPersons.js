import { check,fields,masked } from "../../domain/Person.js";

export class SearchPersons {
    constructor(repository) { this.repository = repository; }

    async execute(actor,input,name = "") {
        fields(input,["page","limit","relationship"]);
        const {page="1",limit="20",relationship} = input;
        check([page,limit].every(value => ["string","number"].includes(typeof value) && /^[1-9]\d{0,5}$/.test(value))
            && +limit <= 50 && (relationship === undefined || relationship === "customer"));
        check(typeof name === "string" && name.length <= 150 && !name.includes("\0"));
        const rows = await this.repository.search(actor.tenantId,{name:name.trim(),customer:!!relationship,
            limit:+limit,offset:(page-1)*limit});
        return {data:rows.map(masked),page:+page,limit:+limit};
    }
}
