
export default class ProductController {

    constructor(
        createProduct,
        getProductById,
        getAllProducts,
        updateProduct,
        deleteProduct
     ) {
        this.createProduct = createProduct;
        this.getProductById = getProductById;
        this.getAllProducts = getAllProducts;
        this.updateProduct = updateProduct;
        this.deleteProduct = deleteProduct;

        // Bind methods so they retain the controller instance
        this.create = this.create.bind(this);
    }


    // POST /api/products
    async create(req, res, next) {

        try {

            // Get authenticated user information
            const tenantId = req.user?.tenantId;
            const userId = req.user?.id;

            if (!tenantId || !userId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required."
                });
            }

            // Execute application use case
            const product = await this.createProduct.execute({
                tenantId,
                userId,
                productData: req.body
            });

            // Return successful response
            return res.status(201).json({
                success: true,
                message: "Product created successfully.",
                data: product
            });

        } catch (error) {

            next(error);

        }
    }



    // GET /api/products/:id
    getById = async (req, res, next) => {

        try {

            const tenantId = req.user?.tenantId;
            const productId = req.params.id;

            const product = await this.getProductById.execute(
                productId,
                tenantId
            );

            return res.status(200).json({
                success: true,
                message: "Product retrieved successfully.",
                data: product
            });

        } catch (error) {
            next(error);
        }
    }

    // GET /api/products
    getAll = async (req, res, next) => {

        try {

            const result = await this.getAllProducts.execute({
                tenantId: req.user.tenantId,
                filters: req.query
            });

            return res.status(200).json({
                success: true,
                message: "Products retrieved successfully.",
                count: result.data.length,
                ...result
            });

        } catch (error) {
            next(error);
        }
    };



    update = async (req, res, next) => {

        try {

            const product = await this.updateProduct.execute({
                productId: req.params.id,
                tenantId: req.user.tenantId,
                userId: req.user.id,
                productData: req.body
            });

            return res.status(200).json({
                success: true,
                message: "Product updated successfully.",
                data: product
            });

        } catch (error) {
            next(error);
        }
    };

    delete = async (req, res, next)=>{
        try {

            const { product, deactivated } = await this.deleteProduct.execute({
                productId: req.params.id,
                 tenantId: req.user.tenantId,
                  userId: req.user.id
            });
            return res.status(200).json({
                success: true,
                outcome: deactivated ? "deactivated" : "deleted",
                deactivated,
                message: deactivated ? "Product is in use and was deactivated." : "Product Deleted",
                data: product
            })
        } catch (error) {
            next(error)
        }
    }



}
