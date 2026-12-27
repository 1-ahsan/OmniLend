import { requireAccess } from '../../auth/utils/portalAccess.js';
import { hasReviewPermission } from '../utils/planAccess.js';
import { getSession, hasPermission } from '../../auth/utils/authSession.js';
import apiRequest from '../../../services/api/apiClient.js';

const collection = productId => `/product/${productId}/installment-plans`;
const item = id => `/installment-plans/${id}`;

function checkPlan(action) {
    const user = getSession()?.user;
    if (action === 'approve' || action === 'reject') {
        requireAccess(hasReviewPermission(user, action));
        return;
    }
    requireAccess(user?.branchId && hasPermission('product:view') && hasPermission('installment-plan:view')
        && hasPermission('installment-plan:' + action)
        && (action !== 'create' || user.accountType !== 'tenant_manager' || hasPermission('installment-plan:approve')));
}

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
    async createPlan(productId, payload) {
        checkPlan('create');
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
    async updatePlan(id, payload) {
        checkPlan('update');
        return apiRequest(item(id), {
            method: 'PUT',
            body: JSON.stringify(payload),
        });
    },
    async deletePlan(id) {
        checkPlan('delete');
        return apiRequest(item(id), { method: 'DELETE' });
    },
    async approvePlan(id) {
        checkPlan('approve');
        return apiRequest(`${item(id)}/approve`, { method: 'PATCH' });
    },
    async rejectPlan(id, payload) {
        checkPlan('reject');
        return apiRequest(`${item(id)}/reject`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
    },
};

export default installmentPlanService;

export async function loadPlanPage(key) {
    const [page, actionable] = JSON.parse(key);
    const user = getSession()?.user;
    requireAccess(hasPermission('installment-plan:view') && (hasReviewPermission(user, 'approve')
        || (!actionable && hasReviewPermission(user, 'reject'))));
    return installmentPlanService.getPendingPlans({ page, actionable });
}
