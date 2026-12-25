import { getPurchase, listPurchases, savePurchase } from './purchaseService.js';

export const approvalStates = { pending: 'pending_approval' };

export async function listApprovals() {
    const { pagination } = await listPurchases(JSON.stringify({ actionable: true, limit: 1 }));
    return { totalPending: pagination.total };
}

export const getReview = getPurchase;

export async function decidePurchase(id, action, reason, version) {
    await savePurchase(id, action, action === 'reject' ? { version, reason } : { version });
    return { message: action === 'approve' ? 'Purchase approved and received.' : 'Purchase rejected.' };
}
