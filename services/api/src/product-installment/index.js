
import { pool } from "../config/database.js";
import {PostgresUnitOfWork} from "../config/PostgresUnitOfWork.js";

import ProductController from "./presentation/controllers/ProductController.js";
import { createProductRoutes } from "./presentation/routers/ProductRouter.js";

import CreateProduct from "./application/usecases/product/CreateProduct.js";
import GetProductById from "./application/usecases/product/GetProductById.js";
import GetAllProducts from "./application/usecases/product/GetAllProducts.js";
import UpdateProduct from "./application/usecases/product/UpdateProduct.js";
import DeleteProduct from "./application/usecases/product/DeleteProduct.js";

import {auditLogService} from "../shared/audit-loging/index.js";

import PostgresProductRepository from "./infrastructure/repositories/PostgresProductRepository.js";

const postgresProductRepository = new PostgresProductRepository(pool);
const postgresUnitOfWork = new PostgresUnitOfWork(pool);

const createProduct = new CreateProduct({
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
    productRepository: postgresProductRepository,
    auditLogService
});
const deleteProduct = new DeleteProduct({
    productRepository: postgresProductRepository,
    auditLogService: auditLogService,
    unitOfWork: postgresUnitOfWork
})

const productController = new ProductController(
    createProduct,
    getProductById,
    getAllProducts,
    updateProduct,
    deleteProduct,
    postgresUnitOfWork
);

const productRouter = createProductRoutes(productController);

export { productRouter };
