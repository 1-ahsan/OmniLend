import { RecordLink, TransactionLink } from '../../../shared/components/RecordLink.jsx';
import FinancialFields from '../../vendorPayment/components/FinancialFields.jsx';
import { displayAmount } from '../../vendorPayment/utils/allocations.js';

export default function ReturnList({ rows, base = '' }) {
    if (!rows.length) return <p>No purchase returns recorded.</p>;
    return rows.map(row => (
        <article key={row.id} className="space-y-3 rounded-lg border border-gray-200 bg-white p-4 wrap-anywhere">
            <RecordLink className="font-medium text-blue-700" to={base + encodeURIComponent(row.id)}>
                {row.referenceNumber} · {row.vendor.name}
            </RecordLink>
            <FinancialFields values={{
                Purchase: <TransactionLink type="PURCHASE" id={row.purchaseId} branchId={row.branchId} />, Branch: row.branchId, Date: row.createdAt.slice(0, 10), Quantity: row.totalQuantity,
                'Return value': displayAmount(row.totalAmount), Approval: row.status.replaceAll('_', ' '),
            }} />
        </article>
    ));
}
