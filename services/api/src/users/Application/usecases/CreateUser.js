import User from "../../Domain/Entities/User.js";
import CreateUserValidator from "../Validators/CreateUserValidator.js";

export default class CreateUser {

    constructor(
        userRepository,
        // authorizationService,
        passwordService
    ) {
        this.userRepository = userRepository;
        // this.authorizationService = authorizationService;
        this.passwordService = passwordService;
    }

    async execute(userData, client = null) {

        // 1. Validate incoming data
        CreateUserValidator.validate(userData);

        const {
            tenantId,
            employeeId,
            email,
            password,
            roleName
        } = userData;

        // 2. Find the requested role through Authorization
        const role = await this.userRepository.getRoleByName(roleName,client);

        if (!role) {
            throw new Error(`Role '${roleName}' does not exist.`);
        }

        // 3. Hash the password
        const passwordHash = await this.passwordService.hashPassword(password);
        
        var accountType = null;
        if (roleName === "manager"){
            accountType = "tenant_manager"
        } else if (roleName === "admin"){
            accountType = "tenant_owner"
        } else if (roleName === "OWNER"){
            accountType = "tenant_owner"
        } else {
            accountType = "tenant_user"
        }

    
        // 4. Create User entity
        const user = new User({
            tenantId,
            employeeId,
            email: email.trim().toLowerCase(),
            passwordHash,
            accountType: accountType,
            roleId: role.id
        });
        console.log(user)

        // 5. Save user
        return await this.userRepository.create(user, client);
    }
}