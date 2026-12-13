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



const postgresUnitOfWork = new PostgresUnitOfWork(pool);
const postgresBranchRepository = new PostgresBranchRepository(pool);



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

const controller = new BranchController(
    createBranch,
    getAllBranches,
    getBranchById,
    updateBranch,
    changeBranchStatus,
    softDeleteBranch,
    getBranchOverview
);
export const branch = createTenantRoutes(controller)