import DesignationOperation from "./DesignationOperation.js";
import { id } from "../../validators/DesignationValidator.js";

export default class GetDesignationById extends DesignationOperation {
    async execute(user, designationId) {
        return this.run(user, "view", (actor, client) => this.repository.find(actor, id(designationId), client));
    }
}
