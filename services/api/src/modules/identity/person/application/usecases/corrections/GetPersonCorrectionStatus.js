import { uuid } from "../../../domain/Person.js";

export class GetPersonCorrectionStatus {
    async execute({actor,repo,people,client},{id}) {
        const [person] = await people.lockPeople(actor.tenantId,[uuid(id)],client,true);
        const hasPendingCorrection = await repo.pending([person.id]);
        return {personId:person.id,personVersion:person.version,hasPendingCorrection,
            saleApprovalEligible:!hasPendingCorrection};
    }
}
