import { TransactionLink } from '../../../shared/components/RecordLink.jsx';
import { useDirectoryState } from '../../../shared/hooks/useDirectoryState.js';
import { useVendorFinance } from '../hooks/usePayments.js';
import FinancialFields from './FinancialFields.jsx';
import PaymentState from './PaymentState.jsx';
import { displayAmount } from '../utils/allocations.js';

const types = {
    purchase_received: 'Purchase received',
    purchase_return: 'Purchase return',
    purchase_adjustment: 'Purchase adjustment',
    payment_approved: 'Payment approved',
    payment_reversal: 'Payment reversal',
    payment_replacement: 'Payment replacement',
};

function fields(resource, row) {
    if (resource === 'ledger') return {
        Date: row.transactionDate?.slice(0, 10),
        Type: types[row.entryType] ?? row.entryType,
        ...(row.purchaseReturnId && { Return: <TransactionLink type="PURCHASE_RETURN" id={row.purchaseReturnId} branchId={row.branchId} /> }),
        ...(row.paymentId && { Payment: <TransactionLink type="VENDOR_PAYMENT" id={row.paymentId} branchId={row.branchId} /> }),
        ...(row.purchaseId && { Purchase: <TransactionLink type="PURCHASE" id={row.purchaseId} branchId={row.branchId} /> }),
        Reference: row.id,
        Description: row.description,
        Debit: displayAmount(row.debit),
        Credit: displayAmount(row.credit),
        'Running balance': displayAmount(row.runningBalance),
    };
    const advance = resource === 'advances';
    return {
        Reference: <TransactionLink type={advance ? 'VENDOR_PAYMENT' : 'PURCHASE'} id={row.id} branchId={row.branchId}>
            {row.referenceNumber ?? row.id}
        </TransactionLink>,
        Date: advance ? row.paymentDate?.slice(0, 10) : row.purchaseDate,
        [advance ? 'Available advance' : 'Outstanding']: displayAmount(advance ? row.availableAdvance : row.outstanding),
    };
}

export function FinanceList({ vendorId, resource, title, filters, children }) {
    const [page, setPage] = useDirectoryState(resource + 'Page', 1);
    const result = useVendorFinance(vendorId, resource, page, filters);
    const { rows, pagination } = result.data ?? {};
    return (
        <section className="space-y-3" aria-label={title}>
            <h2 className="font-semibold">{title}</h2>
            {children?.(() => setPage(1))}
            {!rows ? <PaymentState result={result} /> : !rows.length
                ? <p>No matching records.</p>
                : rows.map(row => (
                    <div className="rounded-lg border border-gray-200 bg-white p-4" key={row.id}>
                        <FinancialFields values={fields(resource, row)} />
                    </div>
                ))}
            {pagination && (page > 1 || pagination.totalPages > 1) && (
                <nav aria-label={title + ' pages'} className="flex flex-wrap items-center gap-3">
                    <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}
                        className="rounded-md border border-gray-300 px-3 py-2 disabled:opacity-50">Previous</button>
                    <span>Page {page} of {pagination.totalPages} · {pagination.total} records</span>
                    <button type="button" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}
                        className="rounded-md border border-gray-300 px-3 py-2 disabled:opacity-50">Next</button>
                </nav>
            )}
        </section>
    );
}

const field = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2';

export default function VendorLedger({ vendorId }) {
    const [filters, setFilters] = useDirectoryState('ledgerFilters', { from: '', to: '', entryType: '' });
    return (
        <FinanceList vendorId={vendorId} resource="ledger" title="Vendor ledger" filters={filters}>
            {resetPage => {
                const bind = key => ({
                    value: filters[key],
                    onChange: event => {
                        resetPage();
                        setFilters({ ...filters, [key]: event.target.value });
                    },
                });
                return (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <select aria-label="Transaction type" className={field} {...bind('entryType')}>
                            <option value="">Transaction type · All</option>
                            {Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                        </select>
                        <label className={field}>From <input type="date" max={filters.to} {...bind('from')} /></label>
                        <label className={field}>To <input type="date" min={filters.from} {...bind('to')} /></label>
                    </div>
                );
            }}
        </FinanceList>
    );
}
