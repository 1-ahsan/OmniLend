import { TransactionLink, RecordLink } from '../../../shared/components/RecordLink.jsx';
import { hasPermission } from '../../auth/utils/authSession.js';
import { inventoryPath } from '../../inventory/utils/inventoryScope.js';
import FinancialFields from '../../vendorPayment/components/FinancialFields.jsx';
import { displayAmount } from '../../vendorPayment/utils/allocations.js';
import { money } from '../../purchase/utils/amounts.js';

export default function ReturnInfo({ record, draft = false }) {
    return (
        <section className="space-y-4 rounded-lg border border-gray-200 bg-white p-4">
            <FinancialFields values={{
                Purchase: draft ? record.purchaseReference ?? record.purchaseId :
                    <TransactionLink type="PURCHASE" id={record.purchaseId} branchId={record.branchId}>
                        {record.purchaseReference ?? record.purchaseId}
                    </TransactionLink>,
                Vendor: record.vendor.name,
                Branch: record.branchId, Reason: record.reason, Quantity: record.totalQuantity,
                ...!draft && {
                    Approval: record.status.replaceAll('_', ' '), Submitted: record.submittedAt,
                    'Created by': record.createdBy, 'Decision by': record.approvedBy ?? record.rejectedBy,
                    'Decision date': record.approvedAt ?? record.rejectedAt,
                    ...(record.rejectionReason && { 'Rejection reason': record.rejectionReason }),
                },
            }} />
            {record.units.map(unit => (
                <div key={unit.inventoryUnitId ?? unit.id} className="border-t border-gray-200 pt-3">
                    <FinancialFields values={{
                        Serial: !draft && hasPermission('inventory:view') && unit.inventoryUnitId
                            ? <RecordLink className="text-blue-700" to={inventoryPath() + '/units/' + unit.inventoryUnitId}>{unit.serialNumber}</RecordLink>
                            : unit.serialNumber,
                        IMEIs: unit.imeis.join(', ') || 'None',
                        Product: unit.productId, 'Unit cost': displayAmount(unit.unitCost),
                    }} />
                </div>
            ))}
            {draft ? <>
                <FinancialFields values={{
                    'Estimated return value': money(record.estimate),
                    'Estimated remaining outstanding': money(record.outstanding),
                    'Estimated advance released': money(record.released),
                }} />
                <p>Approval removes these units from available stock. The server confirms the final credit and any advance released.</p>
            </> : <p className="font-semibold">Return value · {displayAmount(record.totalAmount)}</p>}
        </section>
    );
}
