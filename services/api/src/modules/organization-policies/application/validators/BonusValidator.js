import BonusPolicy from "../../domain/entities/BonusPolicy.js";
import { check } from "../../domain/entities/Designation.js";
import { id, keys } from "./DesignationValidator.js";
import { date, pagination } from "./CalendarValidator.js";

export function bonusInput(body) {
    keys(body, ["automatic", "name", "description", "bonusType", "calculationType", "fixedAmount", "percentage",
        "minimumQualifyingAmount", "designationIds", "effectiveFrom", "effectiveTo"]);
    check(typeof body.name === "string" && body.name.trim() && body.name.length <= 120 && !body.name.includes("\0"),
        400, "Invalid policy name");
    check(body.description == null || (typeof body.description === "string" && body.description.length <= 500
        && !body.description.includes("\0")), 400, "Invalid description");
    check(body.automatic === undefined || typeof body.automatic === "boolean", 400, "Invalid automatic flag");
    if (body.automatic) {
        check(["SALES", "RECOVERY"].includes(body.bonusType) && body.minimumQualifyingAmount == null
            && (body.designationIds === undefined || (Array.isArray(body.designationIds) && !body.designationIds.length)),
            400, "Automatic bonuses require tenant-wide sales or recovery terms");
    } else check(Array.isArray(body.designationIds) && body.designationIds.length, 400, "Designations required");
    const designationIds = (body.designationIds ?? []).map(id).sort();
    check(new Set(designationIds).size === designationIds.length, 400, "Duplicate designation");
    const effectiveFrom = date(body.effectiveFrom);
    const effectiveTo = body.effectiveTo == null ? null : date(body.effectiveTo);
    check(!effectiveTo || effectiveTo > effectiveFrom, 400, "End must follow start");
    BonusPolicy.validate(body);
    return { ...body, name: body.name.trim(), designationIds, effectiveFrom, effectiveTo };
}

export function bonusFilters(query, actor, today) {
    const page = pagination(query, ["bonusType", "designationId", "policyKey", "history", "active", "at"]);
    const { history = "false", active, bonusType, designationId, policyKey, at } = query;
    check(["true","false"].includes(history) && [undefined,"true","false"].includes(active)
        && !(history === "true" && (active !== undefined || at !== undefined)), 400, "Invalid policy filter");
    check(actor.owner || (history === "false" && active !== "false" && at === undefined), 403, "Owner required");
    return { ...page, day: at === undefined ? today : date(at),
        active: history === "true" ? null : active !== "false",
        bonusType: bonusType === undefined ? null : BonusPolicy.category(bonusType),
        designationId: designationId === undefined ? null : id(designationId),
        policyKey: policyKey === undefined ? null : id(policyKey) };
}
