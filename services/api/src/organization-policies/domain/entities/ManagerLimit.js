import { check } from "./Designation.js";

export default class ManagerLimit {
    static validate(maximum) {
        check(Number.isInteger(maximum) && maximum > 0 && maximum <= 2147483647,
            400, "Expected a positive integer manager limit");
    }
}
