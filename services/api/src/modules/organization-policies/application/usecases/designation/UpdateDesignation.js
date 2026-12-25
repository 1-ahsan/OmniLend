import DesignationOperation from "./DesignationOperation.js";
import Designation from "../../../domain/entities/Designation.js";
import { keys } from "../../validators/DesignationValidator.js";

export default class UpdateDesignation extends DesignationOperation {
    async execute(user, designationId, body) {
        keys(body, ["name"]);
        return this.change(user, designationId, "update", { name: Designation.nameOf(body.name) });
    }
}
