import apiRequest from '../../../services/api/apiClient.js';

const collection = productId => `/product/${productId}/installment-plans`;
const item = id => `/installment-plans/${id}`;

const installmentPlanService = {
    async getPendingPlans({ actionable = true, page, limit = 20 }) {
        const params = new URLSearchParams({ actionable, limit });
        if (page !== undefined) params.set('page', page);
        const { data } = await apiRequest('/installment-plans/pending?' + params);
        const pagination = data?.pagination;
        if (!Array.isArray(data?.plans) || pagination?.page !== (page ?? 1) ||
            !Number.isSafeInteger(pagination.total) || pagination.total < 0 ||
            !Number.isSafeInteger(pagination.totalPages)) {
            throw new Error('Invalid installment plan queue.');
        }
        return data;
    },
    createPlan(productId, payload) {
        return apiRequest(collection(productId), {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },
    getPlansByProductId(productId) {
        return apiRequest(collection(productId), { method: 'GET' });
    },
    getPlanById(id) {
        return apiRequest(item(id), { method: 'GET' });
    },
    updatePlan(id, payload) {
        return apiRequest(item(id), {
            method: 'PUT',
            body: JSON.stringify(payload),
        });
    },
    deletePlan(id) {
        return apiRequest(item(id), { method: 'DELETE' });
    },
    approvePlan(id) {
        return apiRequest(`${item(id)}/approve`, { method: 'PATCH' });
    },
    rejectPlan(id, payload) {
        return apiRequest(`${item(id)}/reject`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
    },
};

export default installmentPlanService;

export async function loadPlanPage(page) {
    try {
        const data = await installmentPlanService.getPendingPlans({ page });
        return { ...data, rejectOnly: false };
    } catch (error) {
        if (error.status !== 403) throw error;
        // The pending review query also authorizes Managers with rejection rights only.
        const data = await installmentPlanService.getPendingPlans({ page, actionable: false });
        return { ...data, rejectOnly: true };
    }
}
