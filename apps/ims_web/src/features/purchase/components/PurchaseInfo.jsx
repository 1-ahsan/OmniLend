import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { hasPermission } from '../../auth/utils/authSession.js';
import { canOpen } from '../../auth/utils/portalAccess.js';
import { directoryPath, validReference } from '../../../shared/utils/navigation.js';
import { inventoryPath } from '../../inventory/utils/inventoryScope.js';
import { productLabel } from '../utils/productLabel.js';
import { lineTotal, minorUnits, money, totals } from '../utils/amounts.js';

export function Summary({ lines }) {
    const { count, subtotal } = totals(lines);
    return (
        <dl className="grid gap-4 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-4">
            {Object.entries({
                'Line items': lines.length, 'Total quantity': count?.toString() ?? '—',
                Subtotal: money(subtotal), 'Purchase total': money(subtotal),
            }).map(([label, value]) => (
                <div key={label}><dt className="text-gray-500">{label}</dt><dd className="mt-1 font-semibold">{value}</dd></div>
            ))}
        </dl>
    );
}


export default function PurchaseInfo({ purchase, retry }) {
    const { vendor, branch, date, reference, notes, lines, status, createdBy, approvedBy } = purchase;
    return (
        <div className="space-y-4 wrap-anywhere">
            {retry && ((canOpen('vendors') && vendor.unavailable) ||
                (canOpen('products') && lines.some(line => line.product.unavailable))) &&
                <p role="status">Some vendor or product details are unavailable. <button type="button" className="underline" onClick={retry}>Retry related details</button></p>}
            <dl className="grid gap-x-4 gap-y-2 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-2">
                {Object.entries({
                    Vendor: status && canOpen('vendors') && validReference(purchase.vendorId) && !vendor.unavailable
                        ? <RecordLink className="text-blue-700" to={directoryPath('vendors') + '/' + purchase.vendorId}>{vendor.name}</RecordLink>
                        : canOpen('vendors') ? vendor.name : purchase.vendorId, 'Receiving branch': branch, 'Purchase date': date,
                    Reference: reference, Status: status?.replaceAll('_', ' '),
                    'Created by': createdBy, Created: purchase.createdAt,
                    'Approved by': approvedBy, Approved: purchase.approvedAt, Received: purchase.receivedAt,
                    'Received quantity': purchase.receivedQuantity, 'Rejected by': purchase.rejectedBy,
                    'Change reason': purchase.reason, ...(canOpen('vendors') && { 'Contact person': vendor.contactPerson, Phone: vendor.phone }),
                    'Rejection reason': purchase.rejectionReason, Notes: notes || 'None',
                }).filter(([, value]) => value).map(([label, value]) => (
                    <div key={label}><dt className="text-gray-500">{label}</dt><dd className="whitespace-pre-line">{value}</dd></div>
                ))}
            </dl>
            <section className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
                {lines.map(line => (
                    <div key={line.key} className="grid gap-2 p-4 sm:grid-cols-3">
                        <strong>{status && canOpen('products') && validReference(line.productId) && !line.product.unavailable
                            ? <RecordLink className="text-blue-700" to={directoryPath('products') + '/' + line.productId}>{productLabel(line.product)}</RecordLink>
                            : canOpen('products') ? productLabel(line.product) : line.productId}</strong>
                        <span>{line.quantity} × {money(minorUnits(line.cost))}</span>
                        <span className="sm:text-right">{money(purchase.totalAmount != null ? minorUnits(line.subtotal) : lineTotal(line))}</span>
                        {line.units.map((unit, i) => (
                            <p key={i} className="sm:col-span-full">Serial · {purchase.status === 'received' && hasPermission('inventory:view')
                                ? <RecordLink className="text-blue-700" to={inventoryPath() + '?' + new URLSearchParams({
                                    view: 'units', productId: line.product.id, q: unit.serialNumber.slice(0, 100),
                                })}>{unit.serialNumber}</RecordLink>
                                : unit.serialNumber}
                                {!!unit.imeis.length && <> · IMEI {Array.isArray(unit.imeis) ? unit.imeis.join(', ') : unit.imeis}</>}
                            </p>
                        ))}
                    </div>
                ))}
            </section>
            {purchase.totalAmount != null ? <p className="font-semibold">
                Quantity {purchase.totalQuantity} · Purchase total {money(minorUnits(purchase.totalAmount))}
            </p> : <Summary lines={lines} />}
        </div>
    );
}
