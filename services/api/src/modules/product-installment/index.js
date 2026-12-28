
import { authenticate } from "../../system-foundations/authentication/index.js";
import { authorize, authorizationService } from "../../system-foundations/authorization/index.js";
import { isPlanDeletionConflict } from "./infrastructure/installment-plan-errors.js";
import PostgresInstallmentPlanRepository from "./infrastructure/repositories/PostgresInstallmentPlanRepository.js";
import InstallmentPlanService from "./application/services/InstallmentPlanService.js";
import InstallmentPlanController from "./presentation/controllers/InstallmentPlanController.js";
import { createInstallmentPlanRoutes } from "./presentation/routers/InstallmentPlanRouter.js";
import CreateInstallmentPlan from "./application/usecases/installment-plan/CreateInstallmentPlan.js";
import GetPendingInstallmentPlans from "./application/usecases/installment-plan/GetPendingInstallmentPlans.js";
import GetInstallmentPlansByProduct from "./application/usecases/installment-plan/GetInstallmentPlansByProduct.js";
import GetInstallmentPlanById from "./application/usecases/installment-plan/GetInstallmentPlanById.js";
import UpdateInstallmentPlan from "./application/usecases/installment-plan/UpdateInstallmentPlan.js";
import DeleteInstallmentPlan from "./application/usecases/installment-plan/DeleteInstallmentPlan.js";
import ApproveInstallmentPlan from "./application/usecases/installment-plan/ApproveInstallmentPlan.js";
import RejectInstallmentPlan from "./application/usecases/installment-plan/RejectInstallmentPlan.js";
import { pool } from "../../config/database.js";
import {PostgresUnitOfWork} from "../../config/PostgresUnitOfWork.js";

import ProductController from "./presentation/controllers/ProductController.js";
import { createProductRoutes } from "./presentation/routers/ProductRouter.js";

import CreateProduct from "./application/usecases/product/CreateProduct.js";
import GetProductById from "./application/usecases/product/GetProductById.js";
import GetAllProducts from "./application/usecases/product/GetAllProducts.js";
import UpdateProduct from "./application/usecases/product/UpdateProduct.js";
import DeleteProduct from "./application/usecases/product/DeleteProduct.js";

import {auditLogService} from "../../shared/audit-logging/index.js";

import PostgresProductRepository from "./infrastructure/repositories/PostgresProductRepository.js";

const postgresProductRepository = new PostgresProductRepository(pool);
const postgresUnitOfWork = new PostgresUnitOfWork(pool);

const createProduct = new CreateProduct({
    authorizationService,
    unitOfWork: postgresUnitOfWork,
    productRepository: postgresProductRepository,
    auditLogService: auditLogService
});
const getProductById = new GetProductById({
    productRepository: postgresProductRepository
});
const getAllProducts = new GetAllProducts(
    {productRepository: postgresProductRepository}
)
const updateProduct = new UpdateProduct({
    authorizationService,
    unitOfWork: postgresUnitOfWork,
    productRepository: postgresProductRepository,
    auditLogService
});
const deleteProduct = new DeleteProduct({
    authorizationService,
    productRepository: postgresProductRepository,
    auditLogService: auditLogService,
    unitOfWork: postgresUnitOfWork
})

const productController = new ProductController(
    createProduct,
    getProductById,
    getAllProducts,
    updateProduct,
    deleteProduct
);

const productRouter = createProductRoutes(productController);

const installmentPlanService = new InstallmentPlanService({
    authorizationService,
    repository: new PostgresInstallmentPlanRepository(),
    productRepository: postgresProductRepository,
    auditLogService,
    unitOfWork: postgresUnitOfWork,
    operations: {
        create: new CreateInstallmentPlan(),
        pending: new GetPendingInstallmentPlans(),
        list: new GetInstallmentPlansByProduct(),
        view: new GetInstallmentPlanById(),
        update: new UpdateInstallmentPlan(),
        delete: new DeleteInstallmentPlan(),
        approve: new ApproveInstallmentPlan(),
        reject: new RejectInstallmentPlan()
    }
});
const installmentPlanController = new InstallmentPlanController(installmentPlanService, isPlanDeletionConflict);
const installmentPlanRouter = createInstallmentPlanRoutes(installmentPlanController, authenticate, authorize);

export { productRouter, installmentPlanRouter, installmentPlanService };
