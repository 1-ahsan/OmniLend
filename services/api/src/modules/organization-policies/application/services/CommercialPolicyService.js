import { check } from "../../../../shared/validation/references.js";

export class CommercialPolicyService {
    constructor(pricing, duration) {
        this.pricing = pricing;
        this.duration = duration;
    }

    // The caller holds the same tenant lock as policy publication.
    async required(tenant, mode, client) {
        check(["cash","installment"].includes(mode), 400, "Invalid quotation mode");
        const pricing = await this.pricing.current(tenant, client);
        check(pricing, 409, "Commercial pricing policy required");
        const duration = mode === "installment" ? await this.duration.current(tenant, client) : null;
        check(mode === "cash" || duration, 409, "Installment duration policy required");
        return { pricing, duration };
    }
}
