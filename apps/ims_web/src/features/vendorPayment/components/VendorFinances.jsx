import { hasPermission, getSession } from '../../auth/utils/authSession.js';
import { useVendorFinance } from '../hooks/usePayments.js';
import FinancialFields from './FinancialFields.jsx';
import VendorLedger, { FinanceList } from './VendorLedger.jsx';
import PaymentState from './PaymentState.jsx';
import { displayAmount } from '../utils/allocations.js';

function FinancialOverview({ vendorId }) {
    const result = useVendorFinance(vendorId, 'balance');
    const metrics = result.data;
    return (
        <section className="space-y-3 rounded-lg border border-gray-200 bg-white p-5">
            <h2 className="font-semibold">Financial overview</h2>
            {metrics ? <FinancialFields values={{
                'Total purchases': displayAmount(metrics.totalPurchases),
                'Total returns': displayAmount(metrics.totalReturns),
                'Total payments': displayAmount(metrics.totalPayments),
                'Outstanding purchases': displayAmount(metrics.grossOutstanding),
                'Available advances': displayAmount(metrics.availableAdvance),
                'Net payable': displayAmount(metrics.netPayable),
            }} /> : <PaymentState result={result} />}
        </section>
    );
}

export default function VendorFinances({ vendorId }) {
    const user = getSession()?.user;
    if (!user?.branchId) return <p role="status">A branch assignment is required to view vendor finances.</p>;
    const manager = user.accountType === 'tenant_manager' && hasPermission('vendor_ledger:view');
    const outstanding = hasPermission('vendor_ledger:outstanding');
    if (!manager && !outstanding) return null;
    return (
        <>
            <p className="text-gray-500">Financial information is limited to your assigned branch.</p>
            {manager && <FinancialOverview vendorId={vendorId} />}
            {outstanding && <FinanceList vendorId={vendorId} resource="outstanding-purchases" title="Outstanding purchases" />}
            {manager && <FinanceList vendorId={vendorId} resource="advances" title="Available advances" />}
            {manager && <VendorLedger vendorId={vendorId} />}
        </>
    );
}
