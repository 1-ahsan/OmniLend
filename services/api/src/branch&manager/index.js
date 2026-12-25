import {createTenantRoutes} from './presentation/routers/branchRouter.js';
import {BranchController} from './presentation/controllers/branchController.js';

import {CreateBranch} from './application/usecases/branches/CreateBranch.js';
import GetAllBranches from './application/usecases/branches/GetAllBranches.js';
import GetBranchById from './application/usecases/branches/GetBranchById.js';
import UpdateBranch from './application/usecases/branches/UpdateBranch.js';
import ChangeBranchStatus from './application/usecases/branches/ChangeBranchStatus.js';
import SoftDeleteBranch from './application/usecases/branches/SoftDeleteBranch.js';
import GetBranchOverview from './application/usecases/branches/GEtBranchOverview.js';

import { PostgresTenantRepository } from "../tenant/infrastructure/repositories/PostgresTenantRepository.js";
import PostgresEmployeeRepository from "../employee/infrastructure/repositories/PostgresEmployeeRepository.js";
import { discardBranchDrafts } from "../sale-draft/sale-draft.module.js";
import { personCorrectionService } from "../person/person.module.js";
import { auditLogService } from "../shared/audit-loging/index.js";
import { notificationService } from "../shared/notifications/index.js";
import {PostgresUnitOfWork} from '../config/PostgresUnitOfWork.js'
import PostgresBranchRepository from './infrastructure/repositories/PostgresBranchRepository.js';
import { pool } from '../config/database.js';


import { employeeOperations } from "../employee/index.js";
import { createManagerRoutes } from "./presentation/routers/managerRouter.js";
import ManagerController from "./presentation/controllers/managerController.js"

import CreateManager from "./application/usecases/manager/CreateManager.js";
import ManagerLifecycle from "./application/usecases/manager/ManagerLifecycle.js"
import {GetAllManagers} from "./application/usecases/manager/GetAllMAnagers.js"
import {GetManagerById} from "./application/usecases/manager/GetManagerById.js"
import {UpdateManager} from "./application/usecases/manager/UpdateManager.js"

import {PostgresManagerRepository} from "./infrastructure/repositories/PostgresManagerRepository.js";


const postgresUnitOfWork = new PostgresUnitOfWork(pool);
const postgresBranchRepository = new PostgresBranchRepository(pool);
const postgresManagerRepository=  new PostgresManagerRepository(pool);




const branchDependencies = {
    corrections: personCorrectionService,
    unitOfWork: postgresUnitOfWork,
    branchRepository: postgresBranchRepository,
    tenants: new PostgresTenantRepository(pool),
    employees: new PostgresEmployeeRepository(pool),
    audit: auditLogService,
    notifications: notificationService
};
const createBranch = new CreateBranch(branchDependencies);


const getAllBranches = new GetAllBranches(
    postgresBranchRepository
)
const getBranchById = new GetBranchById(
    postgresBranchRepository
)
const updateBranch = new UpdateBranch(branchDependencies);
const changeBranchStatus = new ChangeBranchStatus(branchDependencies);
const softDeleteBranch = new SoftDeleteBranch({ ...branchDependencies, discardBranchDrafts });
const getBranchOverview = new GetBranchOverview(
    postgresBranchRepository
)

const branchController = new BranchController(
    createBranch,
    getAllBranches,
    getBranchById,
    updateBranch,
    changeBranchStatus,
    softDeleteBranch,
    getBranchOverview
);



// -------- manager --------

const getAllManagers = new GetAllManagers(postgresManagerRepository);
const getManagerById = new GetManagerById(postgresManagerRepository);
const createManager = new CreateManager(employeeOperations.create, getManagerById);
const managerLifecycle = new ManagerLifecycle(employeeOperations, getManagerById);
const updateManager = new UpdateManager(employeeOperations.update, getManagerById);
const managerController = new ManagerController(
    createManager,
    getManagerById,
    getAllManagers,
    updateManager,
    managerLifecycle
)


export const branch = createTenantRoutes(branchController)

export const manager = createManagerRoutes(managerController);