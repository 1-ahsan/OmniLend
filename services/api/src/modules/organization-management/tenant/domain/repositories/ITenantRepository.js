
export class ITenantRepository {

    // Create a new tenant
    async create(tenant, client) {
        throw new Error("Method 'create()' must be implemented");
    }

    // Find a tenant by its ID
    async findById(id) {
        throw new Error("Method 'findById()' must be implemented");
    }

    // Retrieve all tenants
    async findAll() {
        throw new Error("Method 'findAll()' must be implemented");
    }

    // Update tenant information
    async update(id, tenantData, client) {
        throw new Error("Method 'update()' must be implemented");
    }

    async softDelete(id, client) {
        throw new Error("Method 'softDelete()' must be implemented");
    }

    async isEmailReserved(email, client, excludeId = null) {
        throw new Error("Method 'isEmailReserved()' must be implemented");
    }

    async isCnicReserved(cnic, client, excludeId = null) {
        throw new Error("Method 'isCnicReserved()' must be implemented");
    }

    // Return the locked tenant entity for a mutation.
    async lockForMutation(id, client) {
        throw new Error("Method 'suspend()' must be implemented");
    }

    // Activate a suspended tenant
    async activate(id, client) {
        throw new Error("Method 'activate()' must be implemented");
    }

    async findPaymentReplay(id, key, client) {
        throw new Error("Method 'findPaymentReplay()' must be implemented");
    }

    async insertPayment(payment, client) {
        throw new Error("Method 'insertPayment()' must be implemented");
    }

    // Update tenant subscription payment and due date
    async updatePayment(id, paymentData, client) {
        throw new Error("Method 'updatePayment()' must be implemented");
    }

    async findByEmail(email, client) {
        throw new Error("Method 'findByEmail()' must be implemented");
    }

    async findByCnic(cnic, client) {
        throw new Error("Method 'findByCnic()' must be implemented");
    }

    async suspend(id, reason, client) {
        throw new Error("Method 'suspend()' must be implemented"); 
    }
    // Retrieve aggregated tenant dashboard overview
    async getOverview() {
        throw new Error("Method 'getOverview()' must be implemented");
    }
}

