import DesignationOperation from "./DesignationOperation.js";
import { keys } from "../../validators/DesignationValidator.js";

export default class ReactivateDesignation extends DesignationOperation {
    async execute(user, designationId, body) {
        keys(body ?? {}, []);
        return this.change(user, designationId, "reactivate", { active: true });
    }
}
