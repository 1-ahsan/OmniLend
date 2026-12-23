
import { Manager } from "../../../domain/entities/Manager.js";

export default class CreateManager {

    constructor(
        managerRepository,
        unitOfWork,
        userService,
        policies
    ) {
        this.managerRepository = managerRepository;
        this.unitOfWork = unitOfWork;
        this.userService = userService;
        this.policies = policies;
    }

    async execute({
        branchId = null,
        name,
        phone,
        cnic,
        email,
        password,
        salary,
        bonus,
        joiningDate
    }, user) {
        return await this.unitOfWork.execute(async (client) => {
            await this.policies.authorizeManagerWrite(user, "create", client);
            const tenantId = user.tenantId;
            await this.policies.validateManagerCapacity(tenantId, branchId, null, client);

            // Create manager employee record.
            const manager = new Manager({
                tenantId,
                branchId,
                name,
                phone,
                cnic,
                email,
                salary,
                bonus,
                joiningDate,
                email,
                password
            });

            await this.policies.validateManagerSalary(tenantId, manager.salary, null, client);
            const createdManager = await this.managerRepository.create(
                manager,
                client
            );

            // Create manager login account.
            await this.userService.createUser(
                {
                    tenantId,
                    employeeId: createdManager.id,
                    email,
                    password,
                    roleName: "manager"
                },
                client
            );

            return createdManager;
        });
    }
}
