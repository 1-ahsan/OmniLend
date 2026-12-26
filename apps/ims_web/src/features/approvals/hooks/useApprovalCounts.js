import { useContext } from 'react';
import { summarizeApprovals } from '../utils/approvalCounts.js';
import { ApprovalQueue } from '../../product/utils/approvalQueue.js';
import { PurchaseQueue } from '../../purchase/utils/purchaseQueue.js';
import { PaymentQueue } from '../../vendorPayment/hooks/usePayments.js';
import { ReturnQueue } from '../../purchaseReturn/hooks/useReturns.js';
import { TransferQueue } from '../../stockTransfer/hooks/useTransfers.js';

export default function useApprovalCounts() {
    const result = summarizeApprovals({
        'installment-plan': useContext(ApprovalQueue),
        purchase: useContext(PurchaseQueue),
        vendor_payment: useContext(PaymentQueue),
        purchase_return: useContext(ReturnQueue),
        stock_transfer: useContext(TransferQueue),
    });
    function refresh() {
        for (const item of result.items) item.retry?.();
    }
    return { ...result, refresh };
}
