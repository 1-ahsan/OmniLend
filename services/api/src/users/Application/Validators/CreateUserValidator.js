export default class CreateUserValidator {

    static validate(data) {
        const errors = [];

        if (!data || typeof data !== "object") {
            throw new Error("User data is required.");
        }

        const {
            tenantId,
            employeeId,
            email,
            password,
            roleName
        } = data;

        if (!tenantId) {
            errors.push("Tenant ID is required.");
        }

        if (roleName != "OWNER"){
            if (!employeeId) {
            errors.push("Employee ID is required.");
            }
        }
        

        if (!email || typeof email !== "string") {
            errors.push("Email is required.");
        } else if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
        ) {
            errors.push("Email format is invalid.");
        }

        if (!password || typeof password !== "string") {
            errors.push("Password is required.");
        } else {
            if (Buffer.byteLength(password, "utf8") > 72) {
                errors.push("Password cannot exceed 72 bytes.");
            }

            if (password.length < 8) {
                errors.push("Password must contain at least 8 characters.");
            }
        }

        // const allowedRoles = [
        //     "OWNER",
        //     "MANAGER",
        //     "DATA_OPERATOR"
        // ];

        if (!roleName || typeof roleName !== "string") {
            errors.push("Role name is required.");
        }

        if (errors.length > 0) {
            throw new Error(errors.join(" "));
        }
    }
}