import DesignationOperation from "./DesignationOperation.js";
import { keys } from "../../validators/DesignationValidator.js";

export default class DeactivateDesignation extends DesignationOperation {
    async execute(user, designationId, body) {
        keys(body ?? {}, []);
        return this.change(user, designationId, "deactivate", { active: false });
    }
}
