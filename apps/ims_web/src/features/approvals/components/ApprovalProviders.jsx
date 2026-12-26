import { useSyncExternalStore } from 'react';
import { permissionState, subscribeSession } from '../../auth/utils/authSession.js';
import { ApprovalQueueProvider } from '../../product/components/ApprovalQueue.jsx';
import { PurchaseQueue, loadQueue } from '../../purchase/utils/purchaseQueue.js';
import { PaymentQueue, loadPaymentCount } from '../../vendorPayment/hooks/usePayments.js';
import { ReturnQueue, loadReturnCount } from '../../purchaseReturn/hooks/useReturns.js';
import { TransferQueue, loadTransferCount } from '../../stockTransfer/hooks/useTransfers.js';
import { useApprovalCount } from '../hooks/useApprovalCount.js';

export default function ApprovalProviders({ children }) {
    useSyncExternalStore(subscribeSession, permissionState);
    const transfers = useApprovalCount('stock_transfer', loadTransferCount);
    const returns = useApprovalCount('purchase_return', loadReturnCount);
    const payments = useApprovalCount('vendor_payment', loadPaymentCount);
    const purchases = useApprovalCount('purchase', loadQueue);
    return (
        <ApprovalQueueProvider>
            <PurchaseQueue.Provider value={purchases}>
                <PaymentQueue.Provider value={payments}>
                    <ReturnQueue.Provider value={returns}>
                        <TransferQueue.Provider value={transfers}>
                            {children}
                        </TransferQueue.Provider>
                    </ReturnQueue.Provider>
                </PaymentQueue.Provider>
            </PurchaseQueue.Provider>
        </ApprovalQueueProvider>
    );
}
