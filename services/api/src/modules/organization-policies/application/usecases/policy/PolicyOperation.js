import { check } from "../../../domain/entities/Designation.js";
import { id } from "../../validators/DesignationValidator.js";

export default class PolicyOperation {
    constructor(resource, { repository, designations, service, unitOfWork, audit, notifications }) {
        this.resource = resource;
        this.salary = resource === "salary-policy";
        this.repository = repository;
        this.designations = designations;
        this.service = service;
        this.unitOfWork = unitOfWork;
        this.audit = audit;
        this.notifications = notifications;
    }

    async run(user, write, callback) {
        try {
            return await this.unitOfWork.execute(async client => {
                const actor = write
                    ? await this.service.writeActor(user, this.resource, "manage", client)
                    : await this.designations.actor(user, "view", client, this.resource);
                check(actor.owner || (!write && (this.resource !== "manager-limit" || actor.branchId)), 403, "Access denied");
                return callback(actor, client);
            });
        } catch (error) {
            if (error.code === "23P01") check(false, 409, "Overlapping policy version");
            throw error;
        }
    }

    async find(actor, policyId, client) {
        const [row] = await this.repository.read(this.salary, actor,
            { policyId: id(policyId), page: 1, limit: 1, history: actor.owner }, client);
        check(row, 404, "Policy not found");
        return row;
    }
}
