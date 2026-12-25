import { randomInt } from "node:crypto";

const length = 12;
const groups = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "!@#$%&*?"];
const alphabet = groups.join("");
const pick = characters => characters[randomInt(characters.length)];

export default class TemporaryPassword {
    constructor(hours = process.env.TEMPORARY_PASSWORD_TTL_HOURS ?? "24") {
        this.hours = Number(hours);
        if (!Number.isSafeInteger(this.hours) || this.hours < 1 || this.hours > 2147483647) {
            throw new Error("Invalid TEMPORARY_PASSWORD_TTL_HOURS");
        }
    }

    generate() {
        const characters = groups.map(pick);
        while (characters.length < length) characters.push(pick(alphabet));

        // Fisher-Yates shuffle keeps the required categories in random positions.
        for (let i = characters.length - 1; i > 0; i--) {
            const j = randomInt(i + 1);
            [characters[i], characters[j]] = [characters[j], characters[i]];
        }
        return characters.join("");
    }
}
