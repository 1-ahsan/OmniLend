
export class BranchController {

    constructor({
        createBranch,
    }) {
        this.createBranch = createBranch;
    }

    // CREATE TENANT
    create = async (req, res, next) => {
        try {
            const branch = await this.createBranch.execute(req.body);

            return res.status(201).json({
                success: true,
                message: "Tenant created successfully",
                data: tenant
            });

        } catch (error) {
            next(error);
        }
    };


    // GET ALL TENANTS
    // getAll = async (req, res, next) => {
    //     try {
    //         const tenants = await this.getAllTenants.execute();

    //         return res.status(200).json({
    //             success: true,
    //             message: "Tenants retrieved successfully",
    //             data: tenants
    //         });

    //     } catch (error) {
    //         next(error);
    //     }
    // };


    // // GET TENANT BY ID
    // getById = async (req, res, next) => {
    //     try {
    //         const tenant = await this.getTenantById.execute(req.params.id);

    //         return res.status(200).json({
    //             success: true,
    //             message: "Tenant retrieved successfully",
    //             data: tenant
    //         });

    //     } catch (error) {
    //         next(error);
    //     }
    // };



}
