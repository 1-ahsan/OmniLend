import { check,uuid } from "../../../domain/Person.js";

export class AssertSaleApprovalEligible {
    constructor(people) { this.people = people; }

    async execute(actor,ids,client,repo,reviewedVersions) {
        check(Array.isArray(ids) && ids.length>0);
        const unique = [...new Set(ids.map(uuid))];
        const people = await this.people.lockPeople(actor.tenantId,unique,client);
        check(!await repo.pending(unique),409,"Pending profile correction");
        if (reviewedVersions!==undefined) {
            check(reviewedVersions && people.every(p => reviewedVersions[p.id]===p.version),
                409,"Review the current participant profiles");
        }
        return people.map(({id,version}) => ({id,version}));
    }
}
