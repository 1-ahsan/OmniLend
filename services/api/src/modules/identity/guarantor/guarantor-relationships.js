import { pool } from "../../../config/database.js";
import { PostgresGuarantorRepository } from "./infrastructure/PostgresGuarantorRepository.js";

const repository = new PostgresGuarantorRepository(pool);

export function createGuarantorRelationships(allowed) {
    return {
        async summary(actor, personId, includeHistory) {
            // Omit unauthorized relationships; null means a visible relationship is absent.
            if (!await allowed(actor, "guarantor:view")) return undefined;
            const guarantor = await repository.find(actor.tenantId, personId);
            if (!guarantor) return null;

            const result = { id: guarantor.id, establishedAt: guarantor.establishedAt };
            if (includeHistory && ["OWNER", "MANAGER"].includes(actor.role)
                && await allowed(actor, "guarantor:history")) {
                const history = await repository.history(actor, personId);
                result.participations = history.map(({ saleId, branchId, approvedAt }) => ({ saleId, branchId, approvedAt }));
            }
            return result;
        }
    };
}
