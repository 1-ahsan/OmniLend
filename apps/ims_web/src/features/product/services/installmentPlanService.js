import apiRequest from '../../../services/api/apiClient.js';

const collection = productId => `/product/${productId}/installment-plans`;
const item = id => `/installment-plans/${id}`;

const installmentPlanService = {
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
