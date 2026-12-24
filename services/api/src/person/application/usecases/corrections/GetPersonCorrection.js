import { check,profile } from "../../../domain/Person.js";

export class GetPersonCorrection {
    async execute({request,actor,person,authorize,protect,repo,log}) {
        if (actor.role==="OWNER" || request.status!=="pending") return request;
        await authorize("view_proposal");
        if (actor.role==="MANAGER") await authorize("review_sensitive");
        const keys = await protect(false);
        const changes = keys.reveal(actor.tenantId,request,await repo.payload(request.id));
        const result = {...request,changes};
        if (actor.role==="MANAGER") {
            check(person.version===request.personVersion,409,"Identity review required");
            result.current = profile(person,keys.open(actor.tenantId,person));
        }
        await log(actor.role==="MANAGER" ? "review_viewed" : "viewed",request);
        return result;
    }
}
