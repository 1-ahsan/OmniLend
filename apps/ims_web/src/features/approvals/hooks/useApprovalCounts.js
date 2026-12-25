import { useContext } from 'react';
import { getSession } from '../../auth/utils/authSession.js';
import { ApprovalQueue } from '../../product/utils/approvalQueue.js';
import { PurchaseQueue } from '../../purchase/utils/purchaseQueue.js';
import { PaymentQueue } from '../../vendorPayment/hooks/usePayments.js';
import { ReturnQueue } from '../../purchaseReturn/hooks/useReturns.js';
import { TransferQueue } from '../../stockTransfer/hooks/useTransfers.js';

export const categories = [
    ['Installment Plans', '/manager/approvals/plans'],
    ['Purchases', '/manager/purchase-approvals'],
    ['Vendor Payments', '/manager/vendor-payment-approvals'],
    ['Purchase Returns', '/manager/purchase-return-approvals'],
    ['Stock Transfers', '/manager/stock-transfer-approvals'],
];

export function summarizeApprovals(user, queues) {
    const items = categories.map(([name, path], index) => {
        const queue = queues[index];
        const count = queue?.data?.totalPending;
        const unavailable = !user?.branchId ? 'Branch assignment required.' : queue?.unavailable;
        const loading = !unavailable && !queue?.error && (queue?.loading || !queue?.data);
        const valid = Number.isSafeInteger(count) && count >= 0;
        const error = unavailable || queue?.error || (!loading && !valid && 'Invalid approval count.');
        const pending = !error && !loading ? count : null;
        return {
            name, path, pending, error, loading,
            retry: unavailable ? null : queue?.retry ?? queue?.refresh,
        };
    });
    const total = items.every(item => item.pending !== null)
        ? items.reduce((sum, item) => sum + item.pending, 0) : null;
    return { items, total };
}

export default function useApprovalCounts() {
    const queues = [
        useContext(ApprovalQueue), useContext(PurchaseQueue), useContext(PaymentQueue),
        useContext(ReturnQueue), useContext(TransferQueue),
    ];
    const result = summarizeApprovals(getSession()?.user, queues);
    function refresh() {
        for (const item of result.items) item.retry?.();
    }
    function refreshBadges() {
        for (const item of result.items) {
            if (!item.loading) item.retry?.();
        }
    }
    return { ...result, refresh, refreshBadges };
}
