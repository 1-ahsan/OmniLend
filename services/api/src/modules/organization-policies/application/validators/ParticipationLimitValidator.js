import { unlimited, validLimit } from "../../domain/entities/ParticipationLimit.js";
import { check } from "../../domain/entities/Designation.js";

export function limits(body) {
    const fields = Object.keys(unlimited);
    check(body && typeof body === "object" && !Array.isArray(body)
        && Object.keys(body).length === fields.length
        && fields.every(key => Object.hasOwn(body,key) && validLimit(body[key])),
        400, "Provide all three participation limits as nonnegative integers or null");
    return body;
}

export function pagination(query) {
    const { page = "1", limit = "20" } = query;
    check(Object.keys(query).every(key => ["page","limit"].includes(key))
        && [page,limit].every(value => typeof value === "string" && /^[1-9]\d{0,7}$/.test(value))
        && Number(limit) <= 100, 400, "Invalid pagination");
    return { page: Number(page), limit: Number(limit) };
}
