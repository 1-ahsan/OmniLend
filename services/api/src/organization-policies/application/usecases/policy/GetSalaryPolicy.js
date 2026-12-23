import PolicyOperation from "./PolicyOperation.js";

export default class GetSalaryPolicy extends PolicyOperation {
    execute(user, policyId) {
        return this.run(user, false, (actor, client) => this.find(actor, policyId, client));
    }
}
