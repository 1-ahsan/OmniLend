import { pool } from "../../../config/database.js";
import { PostgresCustomerRepository } from "./infrastructure/PostgresCustomerRepository.js";

const repository = new PostgresCustomerRepository(pool);

export const customerRelationships = {
    async summary(actor, personId) {
        const customer = await repository.find(actor.tenantId, { personId });
        return customer ? { id: customer.id, establishedAt: customer.establishedAt } : null;
    },

    async establishmentBranch(actor, personId, client) {
        if (typeof client?.query !== "function" || client.getTransactionStatus?.() !== "T") {
            throw new Error("Customer branch lookup requires an active transaction");
        }
        const customer = await repository.find(actor.tenantId, { personId }, client);
        return customer?.branchId ?? null;
    }
};
