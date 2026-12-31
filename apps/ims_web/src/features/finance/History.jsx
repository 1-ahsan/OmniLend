import { useState } from 'react';
import { RecordLink } from '../../shared/components/RecordLink.jsx';
import { homePath } from '../../shared/utils/navigation.js';
import { canOpen } from '../auth/utils/portalAccess.js';
import usePurchaseData from '../purchase/hooks/usePurchaseData.js';
import { field, Pager, Read } from '../sales/Picker.jsx';
import { amount } from '../sales/sales.js';
import { history, pendingHistory, resource, short, statuses } from './reads.js';

export function Summary({ row, cash }) {
    return <div className="space-y-1">
        <p className="font-semibold">{amount(row.amount)} · {row.status}</p>
        {cash ? <>
            <p>{row.managerInitiated ? 'Manager request' : 'Operator handover'} · {row.initiatedAt}</p>
            <p>Operator {short(row.operatorId)} · Manager {short(row.managerId)}</p>
            {row.managerInitiated && row.status === 'pending' &&
                <p>{row.handedOverAt ? 'Awaiting Manager count' : 'Awaiting physical handover'}</p>}
            {row.countedAmount != null && <p>Counted {amount(row.countedAmount)}</p>}
        </> : <>
            <p>{row.paymentDate} · {row.paymentMethod} · Operator {short(row.receivedBy)}</p>
            {row.saleId && <RecordLink className="text-blue-700"
                to={canOpen('sales') ? homePath() + '/sales/' + row.saleId : null}>Sale {short(row.saleId)}</RecordLink>}
            {row.closeReason && <p>Reason · {row.closeReason}</p>}
        </>}
    </div>;
}

export default function History({ cash = false, saleId, select }) {
    const [page, setPage] = useState(1);
    const [status, filter] = useState('');
    const pending = cash && status === 'pending';
    const result = usePurchaseData(pending ? pendingHistory : history, JSON.stringify([cash, page, status, saleId]));
    return <section className="space-y-3">
        <h2 className="font-semibold">{cash ? 'Handover history' : 'Payment history'}</h2>
        <select aria-label="Transaction status" value={status} className={field}
            onChange={event => { filter(event.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            {cash ? <option value="pending">Pending handovers</option> :
                statuses.map(value => <option key={value}>{value}</option>)}
        </select>
        <button className="ml-3 text-blue-700" onClick={result.retry} disabled={result.loading}>Refresh history</button>
        <Read result={result}>{({ rows, more, start, end }) => {
            const records = rows.filter(row => !status || row.status === status);
            return <>
                {pending && <p>History pages {start}–{end} checked. {more ? 'Select Next to search older records.' : 'End of history.'}</p>}
                {!records.length && <p>{pending ? 'No pending handovers in this range.' : 'No matching records on this page.'}</p>}
                {records.map(row => <article key={row.id} className="space-y-2 rounded-md border border-gray-200 bg-white p-3">
                    <Summary row={row} cash={cash} />
                    <RecordLink className="text-blue-700" to={homePath() + '/' + resource(cash) + '/' + row.id}>
                        Open {cash ? 'handover' : 'payment'} {short(row.id)}
                    </RecordLink>
                    {select && <button className="ml-4 text-blue-700" onClick={() => select(row)}>Select this employee</button>}
                </article>)}
                <Pager page={page} setPage={setPage} more={more} />
            </>;
        }}</Read>
    </section>;
}
