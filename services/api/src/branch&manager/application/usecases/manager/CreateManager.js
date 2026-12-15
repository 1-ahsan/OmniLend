
import { Manager } from "../../../domain/entities/Manager.js";

export default class CreateManager {

    constructor(
        managerRepository,
        unitOfWork,
        userService
    ) {
        this.managerRepository = managerRepository;
        this.unitOfWork = unitOfWork;
        this.userService = userService;
    }

    async execute({
        tenantId,
        branchId = null,
        name,
        phone,
        cnic,
        email,
        password,
        salary,
        bonus,
        joiningDate
    }) {

        return await this.unitOfWork.execute(async (client) => {

            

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
