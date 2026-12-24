import { fields,check } from "../../../domain/Person.js";

export class ListPersonCorrections {
    async execute({repo},{query}) {
        fields(query,["status","limit","page"]);
        const limit = Number(query.limit ?? 20), page = Number(query.page ?? 1);
        check(Number.isInteger(limit) && limit>0 && limit<=100 && Number.isSafeInteger(page) && page>0);
        check(query.status===undefined || ["pending","approved","withdrawn","rejected"].includes(query.status));
        return repo.list(query.status,limit,(page-1)*limit);
    }
}
