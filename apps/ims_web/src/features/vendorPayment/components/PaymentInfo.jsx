import { TransactionLink } from '../../../shared/components/RecordLink.jsx';
import { minorUnits, money } from '../../purchase/utils/amounts.js';
import FinancialFields from './FinancialFields.jsx';
import { displayAmount } from '../utils/allocations.js';

export default function PaymentInfo({ payment, draft = false }) {
    const posted = payment.status === 'approved';
    const allocated = payment.allocations?.reduce((sum, item) => sum + minorUnits(item.amount), 0n);
    return (
        <section className="space-y-4 rounded-lg border border-gray-200 bg-white p-5">
            <FinancialFields values={{
                Vendor: payment.vendor.name, Branch: payment.branchId ?? payment.branch, Date: payment.paymentDate ?? payment.date, Method: payment.paymentMethod ?? payment.method,
                Amount: displayAmount(payment.amount),
                [posted ? 'Allocated' : 'Requested allocation']: allocated == null ? 'Unavailable' : money(allocated),
                [posted ? 'Available advance' : 'Proposed advance']: posted
                    ? displayAmount(payment.availableAdvance) : allocated == null ? 'Unavailable' : money(minorUnits(payment.amount) - allocated),
                'External reference': payment.reference || payment.externalReference || 'None',
                ...(payment.reason && { Reason: payment.reason }),
                Notes: payment.notes || 'None',
                ...!draft && {
                    Approval: payment.status.replaceAll('_', ' '), 'Recorded by': payment.createdBy, 'Decision by': payment.approvedBy ?? payment.rejectedBy,
                    'Approved at': payment.approvedAt, 'Rejection reason': payment.rejectionReason,
                },
            }} />
            <h2 className="font-semibold">Purchase allocations</h2>
            {!payment.allocations ? <p>Allocation details unavailable.</p> : !payment.allocations.length
                ? <p>No purchase allocations.</p> : payment.allocations.map(row => (
                    <div key={row.purchaseId} className="flex justify-between gap-4 border-t border-gray-200 pt-2">
                        <span>{draft ? row.reference ?? row.purchaseId :
                            <TransactionLink type="PURCHASE" id={row.purchaseId} branchId={payment.branchId}>
                                {row.reference ?? row.purchaseId}
                            </TransactionLink>}</span><span>{displayAmount(row.amount)}</span>
                    </div>
                ))}
        </section>
    );
}
