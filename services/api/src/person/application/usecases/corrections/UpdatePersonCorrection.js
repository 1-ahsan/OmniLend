import { fields,check } from "../../../domain/Person.js";
import { PersonCorrection } from "../../../domain/PersonCorrection.js";

export class UpdatePersonCorrection {
    async execute({actor,repo,person,request,protect,authorize,log},{body}) {
        fields(body,["version","changes","removeChanges"]);
        check(person.version===request.personVersion,409,"Identity review required");
        await authorize("view_proposal");
        const keys = await protect(true);
        const tenant = actor.tenantId;
        const previous = keys.reveal(tenant,request,await repo.payload(request.id));
        const {delta} = PersonCorrection.propose(person,keys.open(tenant,person),
            body.changes===undefined ? {} : body.changes,previous,body.removeChanges);
        const updated = await repo.advance(request,"pending");
        await repo.savePayload(request.id,keys.protect(tenant,updated,delta),keys.version);
        await log("updated",updated,request);
        return updated;
    }
}
