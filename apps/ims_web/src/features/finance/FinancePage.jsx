import { useState, useSyncExternalStore } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BackLink } from '../../shared/components/RecordLink.jsx';
import AppLayout from '../../shared/layouts/AppLayout.jsx';
import { homePath } from '../../shared/utils/navigation.js';
import { permissionState, sessionRevision, subscribeSession } from '../auth/utils/authSession.js';
import { canOpen } from '../auth/utils/portalAccess.js';
import usePurchaseData from '../purchase/hooks/usePurchaseData.js';
import { Read } from '../sales/Picker.jsx';
import { amount, getSale } from '../sales/sales.js';
import Actions from './Actions.jsx';
import { cashActions, paymentActions } from './actions.js';
import { Counterparty, CurrentBalances } from './Balances.jsx';
import History, { Summary } from './History.jsx';
import { manager, receipt, resource, short, transaction } from './reads.js';

function Receipt({ cash, row, refresh }) {
    const result = usePurchaseData(receipt, JSON.stringify([cash, row.id]));
    return <Read result={result}>{data => <section className="space-y-2 rounded-md border border-gray-200 bg-white p-4">
        <h2 className="font-semibold">Confirmed receipt · {short(data.transactionId)}</h2>
        <p>{data.confirmedAt} · Received by {short(data.receivedBy)} · {amount(data.amount)}</p>
        {!cash && <>
            <h3 className="font-semibold">Allocations</h3>
            {data.lines.map((line, index) => <p key={index}>
                {line.kind === 'down_payment' ? 'Upfront' : 'Installment ' + line.installmentNo + ' · Due ' + line.dueDate}
                {' · '}{amount(line.amount)}
            </p>)}
            {manager() && data.lines.some(line => line.kind === 'down_payment') &&
                <p>Delivered upfront funds cannot be reversed.</p>}
            <Actions actions={paymentActions(row, data)} proof={data} row={row} refresh={refresh} />
        </>}
    </section>}</Read>;
}

function RelatedSale({ row, refresh }) {
    const result = usePurchaseData(getSale, row.saleId);
    return <>
        <Read result={result}>{sale => <>
            <p>Sale {sale.lifecycle.replaceAll('_', ' ')} · Upfront {amount(sale.downPaymentDue)} ·
                Outstanding {amount(sale.outstanding)} · Overdue {amount(sale.overdueAmount)}</p>
            <Actions actions={paymentActions(row)} row={row} sale={sale} refresh={refresh} />
        </>}</Read>
        {result.error && <Actions actions={paymentActions(row).filter(name => name === 'void')} row={row} refresh={refresh} />}
    </>;
}

function Details({ cash, id, refresh }) {
    const result = usePurchaseData(transaction, JSON.stringify([cash, id]));
    return <>
        <BackLink fallback={homePath() + '/' + resource(cash)} />
        <Read result={result}>{row => <>
            <Summary row={row} cash={cash} />
            {cash && <Actions actions={cashActions(row)} row={row} refresh={refresh} />}
            {!cash && (canOpen('sales') ? <RelatedSale row={row} refresh={refresh} />
                : <Actions actions={paymentActions(row)} row={row} refresh={refresh} />)}
            {row.status === 'confirmed' && <Receipt cash={cash} row={row} refresh={refresh} />}
            <CurrentBalances operatorId={manager() ? (cash ? row.operatorId : row.receivedBy) : undefined} />
            <button className="text-blue-700" onClick={() => refresh('')}>Refresh record and balances</button>
        </>}</Read>
    </>;
}

function Directory({ cash, refresh, selected, choose }) {
    const select = row => {
        const id = cash ? (manager() ? row.operatorId : row.managerId) : row.receivedBy;
        choose({ id, name: (manager() ? 'Operator ' : 'Manager ') + short(id) });
        window.scrollTo({ top: 0 });
    };
    return <>
        {!cash && canOpen('sales') && <Link to={homePath() + '/sales'} className="text-blue-700">
            {manager() ? 'View sale balances' : 'Select a sale to record payment'}
        </Link>}
        <Counterparty cash={cash} selected={selected} choose={choose} refresh={refresh} />
        <button className="text-blue-700" onClick={() => refresh('')}>Refresh balances and history</button>
        <History cash={cash} select={manager() || (cash && cashActions(null).length) ? select : undefined} />
    </>;
}

function Workspace({ id, cash }) {
    const [selected, choose] = useState(null);
    const [revision, reload] = useState(0);
    const [notice, notify] = useState(null);
    function refresh(message, data, action) {
        notify({ message, id: ['request', 'initiate'].includes(action) ? data?.id : null });
        reload(value => value + 1);
    }
    return <>
        {notice?.message && <p role="status">{notice.message} {notice.id && <Link className="text-blue-700"
            to={homePath() + '/cash-handovers/' + notice.id}>View handover</Link>}</p>}
        {id ? <Details key={revision} id={id} cash={cash} refresh={refresh} /> :
            <Directory key={revision} cash={cash} refresh={refresh} selected={selected} choose={choose} />}
    </>;
}

export default function FinancePage({ cash = false }) {
    const { id } = useParams();
    const { permissions } = useSyncExternalStore(subscribeSession, permissionState);
    const title = cash ? 'Cash handovers' : 'Customer payments';
    return <AppLayout title={title}>
        <div className="max-w-3xl space-y-4 text-sm wrap-anywhere">
            <h1 className="text-xl font-semibold">{title}{id && ' · ' + short(id)}</h1>
            <Workspace key={JSON.stringify([id, cash, sessionRevision(), permissions])} id={id} cash={cash} />
        </div>
    </AppLayout>;
}
