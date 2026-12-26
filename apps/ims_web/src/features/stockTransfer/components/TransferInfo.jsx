import StockTable from '../../inventory/components/StockTable.jsx';
import { productLabel } from '../../purchase/utils/productLabel.js';
import { hasPermission } from '../../auth/utils/authSession.js';
import TransferTimeline from './TransferTimeline.jsx';

export default function TransferInfo({ record, draft = false }) {
    return (
        <>
            <dl className="grid gap-3 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-3">
                {Object.entries({
                    Source: record.source.name, Destination: record.destination.name, 'Total requested': record.quantity ?? record.items.reduce((sum, item) => sum + item.quantity, 0),
                    Reason: record.reason, 'Requested by': record.requestedBy, Date: record.requestedAt,
                    'Rejection reason': record.rejectionReason, 'Cancellation reason': record.cancellationReason,
                    Status: record.status, 'Resolved by': record.resolvedBy,
                }).filter(([, value]) => value != null && value !== '').map(([label, value]) => (
                    <div key={label}><dt className="text-gray-500">{label}</dt><dd className="whitespace-pre-line">{value}</dd></div>
                ))}
            </dl>
            <StockTable rows={record.lines.map(line => ({ ...line, id: line.product.id }))} columns={[
                ['Product', line => productLabel(line.product)], ['Requested', line => line.quantity],
                ['Units', line => line.units?.length ? line.units.map(unit => (
                    <span className="block" key={unit.inventoryUnitId}>
                        {[unit.serialNumber, ...unit.imeis, unit.status].filter(Boolean).join(' · ')}
                    </span>
                )) : '—'],
            ]} />
            {!draft && hasPermission('stock_transfer:history') && <TransferTimeline events={record.events} />}
        </>
    );
}
