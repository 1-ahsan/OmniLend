import { randomBytes } from "node:crypto";

export default class TemporaryPassword {
    constructor(hours = process.env.TEMPORARY_PASSWORD_TTL_HOURS ?? "24") {
        this.hours = Number(hours);
        if (!Number.isSafeInteger(this.hours) || this.hours < 1 || this.hours > 2147483647) {
            throw new Error("Invalid TEMPORARY_PASSWORD_TTL_HOURS");
        }
    }

    generate() {
        return randomBytes(24).toString("base64url");
    }
}
