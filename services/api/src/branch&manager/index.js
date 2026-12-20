import {createTenantRoutes} from './presentation/routers/branchRouter.js';
import {BranchController} from './presentation/controllers/branchController.js';

import {CreateBranch} from './application/usecases/branches/CreateBranch.js';
import GetAllBranches from './application/usecases/branches/GetAllBranches.js';
import GetBranchById from './application/usecases/branches/GetBranchById.js';
import UpdateBranch from './application/usecases/branches/UpdateBranch.js';
import ChangeBranchStatus from './application/usecases/branches/ChangeBranchStatus.js';
import SoftDeleteBranch from './application/usecases/branches/SoftDeleteBranch.js';
import GetBranchOverview from './application/usecases/branches/GEtBranchOverview.js';

import {tenantService} from '../tenant/index.js'
import {PostgresUnitOfWork} from '../config/PostgresUnitOfWork.js'
import PostgresBranchRepository from './infrastructure/repositories/PostgresBranchRepository.js';
import { pool } from '../config/database.js';


import { organizationPolicyService } from "../organization-policies/index.js";
import { createManagerRoutes } from "./presentation/routers/managerRouter.js";
import ManagerController from "./presentation/controllers/managerController.js"

import CreateManager from "./application/usecases/manager/CreateManager.js";
import {DeleteManager} from "./application/usecases/manager/DeleteManager.js"
import {GetAllManagers} from "./application/usecases/manager/GetAllMAnagers.js"
import {GetManagerById} from "./application/usecases/manager/GetManagerById.js"
import {UpdateManager} from "./application/usecases/manager/UpdateManager.js"
import { userService } from '../users/index.js';

import {PostgresManagerRepository} from "./infrastructure/repositories/PostgresManagerRepository.js";


const postgresUnitOfWork = new PostgresUnitOfWork(pool);
const postgresBranchRepository = new PostgresBranchRepository(pool);
const postgresManagerRepository=  new PostgresManagerRepository(pool);




const createBranch = new CreateBranch(
    tenantService,
    postgresUnitOfWork,
    postgresBranchRepository
)
// console.log(typeof(createBranch))


const getAllBranches = new GetAllBranches(
    postgresBranchRepository
)
const getBranchById = new GetBranchById(
    postgresBranchRepository
)
const updateBranch = new UpdateBranch(
    postgresBranchRepository
)
const changeBranchStatus = new ChangeBranchStatus(
    postgresBranchRepository
)
const softDeleteBranch = new SoftDeleteBranch(
    postgresBranchRepository
)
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

const createManager = new CreateManager(
    postgresManagerRepository,
    postgresUnitOfWork,
    userService,
    organizationPolicyService
)
const deleteManager = new DeleteManager(
    postgresManagerRepository
)
const getAllManagers = new GetAllManagers(
    postgresManagerRepository
)
const getManagerById = new GetManagerById(
    postgresManagerRepository
)
const updateManager = new UpdateManager(
    postgresManagerRepository,
    postgresUnitOfWork,
    organizationPolicyService
)


const managerController = new ManagerController(
    createManager,
    getManagerById,
    getAllManagers,
    updateManager,
    deleteManager
)


export const branch = createTenantRoutes(branchController)

export const manager = createManagerRoutes(managerController);