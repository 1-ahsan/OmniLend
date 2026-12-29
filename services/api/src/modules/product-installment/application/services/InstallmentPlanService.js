import InstallmentPlan from "../../domain/entities/InstallmentPlan.js";

function fail(statusCode, message) {
    throw Object.assign(new Error(message), { statusCode });
}

function validateId(id) {
    if (typeof id !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
        fail(400, "Invalid ID.");
    }
}

export default class InstallmentPlanService {
    constructor({ authorizationService, repository, productRepository, auditLogService, unitOfWork, operations }) {
        this.authorizationService = authorizationService;
        this.repository = repository;
        this.productRepository = productRepository;
        this.auditLogService = auditLogService;
        this.unitOfWork = unitOfWork;
        this.operations = operations;
    }

    async execute(action, input) {
        return this.unitOfWork.execute(client => this.executeInTransaction(action, input, client));
    }

    // The caller owns rollback on any failure, including audit failure.
    async executeInTransaction(action, { user, id, body, filters = {} }, client) {
        if (action !== "pending") {
            validateId(id);
        }
        const { tenantId, id: userId } = user;
        if (!tenantId || !userId) {
            fail(403, "Tenant account required.");
        }

        if (action === "pending") {
            const actor = await this.getActor(user, "view", client);
            if (actor.role !== "manager" || !(actor.canApprove || actor.canReject)) {
                fail(403, "Access denied.");
            }
            return this.operations.pending.execute({ filters, repository: this.repository, actor, client });
        }
        const readOnly = action === "list" || action === "view";
        const actor = await this.getActor(user, readOnly ? "view" : action, client);
        const { product, plan } = await this.loadRecords(action, id, tenantId, readOnly, client);

        if (plan) {
            this.checkAccess(actor, plan, action);
            if (action === "approve" || action === "reject") {
                const expected = body?.expectedRevision;
                if (typeof expected !== "string" || !/^[a-f0-9]{64}$/.test(expected)) {
                    fail(400, "A valid expectedRevision is required.");
                }
                // loadRecords holds FOR UPDATE through the decision and audit.
                if (expected !== plan.revision) {
                    fail(409, "Plan changed. Review the current terms before deciding.");
                }
            }
        }

        return this.operations[action].execute({
            repository: this.repository,
            product,
            actor,
            plan,
            data: this.validateInput(action, body),
            reason: body?.rejectionReason,
            client,
            log: this.createAuditLogger(actor, product.id, client),
            fail
        });
    }

    async getActor(user, permission, client) {
        const { tenantId, id: userId, employeeId, branchId } = user;
        let actor;
        if (permission === "view") {
            actor = await this.repository.actor(tenantId, userId, permission, client);
        } else {
            await this.authorizationService.authorizeWrite(user, "installment-plan:" + permission, client);
            actor = { tenantId, userId, employeeId, branchId, role: user.role.toLowerCase() };
        }
        if (!actor || !["owner", "manager", "data_operator"].includes(actor.role)) {
            fail(403, "Access denied.");
        }
        if (actor.role !== "owner" && !actor.branchId) {
            fail(403, "Access denied.");
        }
        return actor;
    }

    async loadRecords(action, id, tenantId, readOnly, client) {
        const byProduct = action === "list" || action === "create";
        let plan = null;

        // Resolve the parent first so every write locks the product before the plan.
        if (!byProduct) {
            plan = await this.repository.find(id, tenantId, client);
            if (!plan) {
                fail(404, "Plan not found.");
            }
        }

        const productId = byProduct ? id : plan.productId;
        const product = readOnly
            ? await this.productRepository.findById(productId, tenantId, client)
            : await this.productRepository.findByIdForUpdate(productId, tenantId, client);

        if (!product) {
            fail(404, "Product not found.");
        }
        if (plan && !readOnly) {
            plan = await this.repository.find(id, tenantId, client, true);
            if (!plan || plan.productId !== product.id) {
                fail(404, "Plan not found.");
            }
        }
        return { product, plan };
    }

    validateInput(action, body) {
        if (action !== "create" && action !== "update") {
            return;
        }
        try {
            return new InstallmentPlan(body);
        } catch (error) {
            if (error instanceof RangeError) {
                fail(400, error.message);
            }
            throw error;
        }
    }

    createAuditLogger(actor, productId, client) {
        return (event, oldValues, newValues, metadata = {}) => {
            return this.auditLogService.log({
                tenantId: actor.tenantId,
                userId: actor.userId,
                branchId: actor.branchId ?? null,
                entityType: "installment_plan",
                entityId: (newValues ?? oldValues).id,
                action: "installment_plan_" + event,
                oldValues,
                newValues,
                metadata: { productId, ...metadata }
            }, client);
        };
    }

    checkAccess(actor, plan, action) {
        const hasBranchAccess = actor.role === "owner" || actor.branchId === plan.createdBranchId;
        if (!hasBranchAccess && plan.approvalStatus !== "approved") {
            fail(404, "Plan not found.");
        }
        if (action === "view") {
            return;
        }
        if (!hasBranchAccess) {
            fail(403, "Cannot modify another branch's plan.");
        }

        const isOperator = actor.role === "data_operator";
        if (action === "approve" || action === "reject") {
            if (isOperator) {
                fail(403, "Manager or owner required.");
            }
            if (plan.approvalStatus !== "pending") {
                fail(409, "Plan is not pending.");
            }
            return;
        }

        const isCreator = actor.userId === plan.createdByUserId;
        if (isOperator && (!isCreator || plan.approvalStatus === "approved")) {
            fail(403, "Only your own pending or rejected plans can be modified.");
        }
    }
}
