import { fields,uuid,check } from "../../../domain/Person.js";
import { PersonCorrection } from "../../../domain/PersonCorrection.js";

export class CreatePersonCorrection {
    async execute({actor,repo,people,client,protect,log},{body}) {
        fields(body,["personId","personVersion","changes"]);
        check(Number.isSafeInteger(body.personVersion) && body.personVersion>0);
        const tenant = actor.tenantId;
        const [person] = await people.lockPeople(tenant,[uuid(body.personId)],client);
        check(person.version===body.personVersion,409,"Identity review required");
        check(!await repo.pending([person.id]),409,"Correction already pending");
        const keys = await protect(true);
        const {delta} = PersonCorrection.propose(person,keys.open(tenant,person),body.changes);
        const request = await repo.create(person);
        await repo.savePayload(request.id,keys.protect(tenant,request,delta),keys.version);
        await log("requested",request);
        return request;
    }
}
