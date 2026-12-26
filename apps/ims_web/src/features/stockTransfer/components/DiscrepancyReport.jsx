import { hasPermission } from '../../auth/utils/authSession.js';

export default function DiscrepancyReport({ record }) {
    const serial = id => record.units.find(unit => unit.inventoryUnitId === id)?.serialNumber || id;
    return (
        <section className="space-y-3">
            {record.status === 'discrepancy' && <p role="alert" className="text-amber-800">
                Unresolved discrepancy. Stock remains in transit. Recheck scans or await Owner resolution.
            </p>}
            {hasPermission('stock_transfer:history') && record.attempts.map(({ id, receipt, createdAt, attemptedBy }) => (
                <details key={id} className="rounded-lg border border-gray-200 bg-white p-4">
                    <summary>Inspection · {createdAt} · {receipt.outcome}</summary>
                    <p>{attemptedBy} · {receipt.notes}</p>
                    <p>Observed {receipt.observed.length} of {receipt.expectedQuantity} expected</p>
                    {receipt.observed.map(unit => <p key={unit.serialNumber}>
                        {[unit.serialNumber, ...unit.imeis, unit.damaged && 'Damaged'].filter(Boolean).join(' · ')}
                    </p>)}
                    {['missing', 'unexpected', 'mismatched', 'damaged'].map(key =>
                        receipt[key].length > 0 && <p key={key}>{key}: {receipt[key].map(serial).join(', ')}</p>)}
                </details>
            ))}
        </section>
    );
}
