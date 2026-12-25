import { fields,check } from "../../../domain/Person.js";
import { PersonCorrection } from "../../../domain/PersonCorrection.js";

export class ApprovePersonCorrection {
    constructor(hasVersionedEvent) {
        this.hasVersionedEvent = hasVersionedEvent;
    }

    async execute({actor,repo,people,client,request,person,protect,authorize,log},{body}) {
        fields(body,["version"]);
        await authorize("view_proposal");
        await authorize("review_sensitive");
        check(person.version===request.personVersion,409,"Identity review required");
        check(await this.hasVersionedEvent({
            tenantId:actor.tenantId,branchId:actor.branchId,actorUserId:actor.id,
            entityType:"person_correction",entityId:request.id,
            action:"person.correction_review_viewed",version:request.version
        },client),409,"Review the latest correction before approval");
        const tenant = actor.tenantId;
        const keys = await protect(false);
        const changes = keys.reveal(tenant,request,await repo.payload(request.id));
        const {profile} = PersonCorrection.propose(person,keys.open(tenant,person),changes);
        const personVersion = await people.updateApprovedProfile(actor,person,profile,client);
        const resolved = await repo.advance(request,"approved");
        await repo.clear(request.id);
        await log("approved",resolved,request);
        return {...resolved,personVersion};
    }
}
