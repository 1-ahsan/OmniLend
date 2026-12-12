import {createTenantRoutes} from './presentation/routers/branchRouter.js';
import {BranchController} from './presentation/controllers/branchController.js';

import {CreateBranch} from './application/usecases/branches/CreateBranch.js';

import {TenantService} from '../tenant/TenantServices.js'
import {PostgresUnitOfWork} from '../config/PostgresUnitOfWork.js'

const postgresUnitOfWork = new PostgresUnitOfWork();

const createBranch = new CreateBranch(
    TenantService,
    postgresUnitOfWork
)

const controller = new BranchController(
    createBranch
);
export const branch = createTenantRoutes(controller)