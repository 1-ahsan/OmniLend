import BonusOperation from "./BonusOperation.js";

export default class GetBonusPolicy extends BonusOperation {
    execute(user, policyId) {
        return this.run(user, false, (actor, client) => this.version(actor, policyId, client));
    }
}
