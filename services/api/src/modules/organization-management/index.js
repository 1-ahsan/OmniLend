import {createTenantRoutes} from './branch/presentation/routers/branchRouter.js';
import {BranchController} from './branch/presentation/controllers/branchController.js';

import {CreateBranch} from './branch/application/usecases/branches/CreateBranch.js';
import GetAllBranches from './branch/application/usecases/branches/GetAllBranches.js';
import GetBranchById from './branch/application/usecases/branches/GetBranchById.js';
import UpdateBranch from './branch/application/usecases/branches/UpdateBranch.js';
import ChangeBranchStatus from './branch/application/usecases/branches/ChangeBranchStatus.js';
import SoftDeleteBranch from './branch/application/usecases/branches/SoftDeleteBranch.js';
import GetBranchOverview from './branch/application/usecases/branches/GEtBranchOverview.js';

import { lockTenantForUpdate } from "./tenant/index.js";
import { authorizationService } from "../../system-foundations/authorization/index.js";
import { discardBranchDrafts } from "../sales/sale-draft/sale-draft.module.js";
import { personCorrectionService } from "../identity/person/person.module.js";
import { auditLogService } from "../../shared/audit-logging/index.js";
import { notificationService } from "../../shared/notifications/index.js";
import {PostgresUnitOfWork} from '../../config/PostgresUnitOfWork.js'
import PostgresBranchRepository from './branch/infrastructure/repositories/PostgresBranchRepository.js';
import { pool } from '../../config/database.js';


import { employeeOperations, ownerRecipientIds } from "./employee/index.js";
import { createManagerRoutes } from "./manager/presentation/routers/managerRouter.js";
import ManagerController from "./manager/presentation/controllers/managerController.js"

import CreateManager from "./manager/application/usecases/manager/CreateManager.js";
import ManagerLifecycle from "./manager/application/usecases/manager/ManagerLifecycle.js"
import {GetAllManagers} from "./manager/application/usecases/manager/GetAllMAnagers.js"
import {GetManagerById} from "./manager/application/usecases/manager/GetManagerById.js"
import {UpdateManager} from "./manager/application/usecases/manager/UpdateManager.js"

import {PostgresManagerRepository} from "./manager/infrastructure/repositories/PostgresManagerRepository.js";


const postgresUnitOfWork = new PostgresUnitOfWork(pool);
const postgresBranchRepository = new PostgresBranchRepository(pool);
const postgresManagerRepository=  new PostgresManagerRepository(pool);




const branchDependencies = {
    authorizationService,
    corrections: personCorrectionService,
    unitOfWork: postgresUnitOfWork,
    branchRepository: postgresBranchRepository,
    lockTenantForUpdate,
    ownerRecipientIds,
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
