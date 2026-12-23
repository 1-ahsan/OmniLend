import bcrypt from "bcrypt";

export default class PasswordService {

    async hashPassword(password) {
        const saltRounds = 12;

        return await bcrypt.hash(password, saltRounds);
    }

    async comparePassword(password, passwordHash) {
        return await bcrypt.compare(password, passwordHash);
    }
}