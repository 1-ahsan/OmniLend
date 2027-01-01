import { useRef, useState, useSyncExternalStore } from 'react';
import { canOpen } from '../auth/utils/portalAccess.js';
import { CurrentBalances } from '../finance/Balances.jsx';
import Actions from '../finance/Actions.jsx';
import History from '../finance/History.jsx';
import { short } from '../finance/reads.js';
import { saleActions } from '../finance/actions.js';
import { Link, useParams } from 'react-router-dom';
import { BackLink, RecordLink } from '../../shared/components/RecordLink.jsx';
import AppLayout from '../../shared/layouts/AppLayout.jsx';
import { homePath } from '../../shared/utils/navigation.js';
import { getSession, permissionState, sessionRevision, subscribeSession } from '../auth/utils/authSession.js';
import usePurchaseData from '../purchase/hooks/usePurchaseData.js';
import { agents, amount, canAssign, getSale, lifecycles, listSales, overdue, reassign } from './sales.js';
import Picker, { field, Pager, primary, Read } from './Picker.jsx';

function Assignment({ sale, refresh }) {
    const [agent, choose] = useState(null);
    const [reason, change] = useState('');
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    async function submit(event) {
        event.preventDefault();
        if (!agent || !reason.trim() || pending.current) return;
        pending.current = true;
        setBusy(true);
        try {
            await reassign(sale, agent.id, reason);
            refresh('Assignment updated.');
        } catch (error) {
            refresh(error.status === 409 ? 'Assignment conflict. Check the current agent and revision.'
                : error.status === 404 ? 'Sale or selected agent unavailable.'
                : 'Update unconfirmed. Check the current assignment before retrying.');
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }
    return <form onSubmit={submit}>
        <fieldset className="space-y-3 rounded-md border border-gray-200 p-4" disabled={busy}>
            <Picker label="New Recovery Agent" load={agents} selected={agent} choose={choose} exclude={sale.recoveryAgentId} />
            <label className="block">Reason<input value={reason} required maxLength={500} className={field + ' block w-full'}
                onChange={event => change(event.target.value)} /></label>
            <button className={primary} disabled={!agent || !reason.trim() || busy}>
                {busy ? 'Saving…' : sale.recoveryAgentId ? 'Reassign agent' : 'Assign agent'}
            </button>
        </fieldset>
    </form>;
}

function Summary({ sale }) {
    return <div className="space-y-1">
        <p>{sale.mode} · {sale.lifecycle.replaceAll('_', ' ')} · {sale.financialStatus}</p>
        <p>Total {amount(sale.totalAmount)} · Upfront {amount(sale.downPaymentDue)} · Outstanding {amount(sale.outstanding)}</p>
        {sale.overdue && <p className="text-amber-800">Overdue {amount(sale.overdueAmount)}</p>}
    </div>;
}

function Detail({ id }) {
    const result = usePurchaseData(getSale, id);
    const [notice, notify] = useState('');
    const manager = getSession()?.user.accountType === 'tenant_manager';
    return <>
        <BackLink fallback={homePath() + '/sales'} />
        {notice && <div role="status">{notice}</div>}
        <Read result={result}>{sale => <>
            <h2 className="font-semibold">Sale {short(sale.id)}</h2>
            <Summary sale={sale} />
            {sale.hasPendingReceipts && <p>Pending payments exist. Review payment history before recording more.</p>}
            <Actions row={sale} actions={saleActions(sale)} refresh={(message, data, action) => {
                notify(action === 'record' ? <Link className="text-blue-700" to={homePath() + '/payments/' + data.id}>
                    Payment recorded. Open payment {short(data.id)} to confirm.
                </Link> : message);
                result.retry();
            }} />
            {manager && sale.mode === 'installment' && <>
                <p>Recovery Agent · {sale.recoveryAgentId === null ? 'Unassigned' : short(sale.recoveryAgentId)}</p>
                {canAssign(sale) && <Assignment sale={sale} refresh={text => { notify(text); result.retry(); }} />}
            </>}
            {manager && sale.referringEmployeeId && <p>Referring employee · {short(sale.referringEmployeeId)}</p>}
            <h2 className="font-semibold">Installments</h2>
            {!sale.installments.length && <p>No scheduled installments.</p>}
            {sale.installments.map(row => <div key={row.id} className="border-b border-gray-200 py-2">
                <p>#{row.installmentNo} · {row.dueDate} · {row.status}</p>
                <p>Amount {amount(row.amount)} · Paid {amount(row.paid)} · Outstanding {amount(row.outstanding)}</p>
            </div>)}
            <CurrentBalances />
            {canOpen('payments') && <History saleId={sale.id} />}
        </>}</Read>
    </>;
}

function Directory({ recovery }) {
    const [page, setPage] = useState(1);
    const [agent, choose] = useState(null);
    const [filter, setFilter] = useState('');
    const result = usePurchaseData(recovery ? overdue : listSales, JSON.stringify([page, recovery ? agent?.id : filter]));
    return <>
        {recovery ? <>
            <p>Overdue installments on assigned, approved sales. Check all overdue sales in Sales.</p>
            <Picker label="Recovery Agent" load={agents} selected={agent} empty="All agents"
                choose={value => { choose(value); setPage(1); }} />
        </> : <select className={field} value={filter} aria-label="Sale lifecycle"
            onChange={event => { setFilter(event.target.value); setPage(1); }}>
            <option value="">All sales</option>
            {lifecycles.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
        </select>}
        <button className="ml-3 text-blue-700" disabled={result.loading} onClick={result.retry}>Refresh</button>
        <Read result={result}>{({ rows, more }) => <>
            {!rows.length && <p>No matching records.</p>}
            {rows.map(row => <article key={recovery ? row.installmentId : row.id}
                className="space-y-2 rounded-md border border-gray-200 bg-white p-4">
                <RecordLink className="text-blue-700" to={homePath() + '/sales/' + (recovery ? row.saleId : row.id)}>
                    Sale {short(recovery ? row.saleId : row.id)}
                </RecordLink>
                {recovery ? <>
                    <p>Agent {short(row.recoveryAgentId)} · Installment #{row.installmentNo} · Due {row.dueDate}</p>
                    <p>Amount {amount(row.amount)} · Paid {amount(row.paid)} · Outstanding {amount(row.outstanding)}</p>
                </> : <Summary sale={row} />}
            </article>)}
            <Pager page={page} setPage={setPage} more={more} />
            <CurrentBalances />
            {canOpen('payments') && <History saleId={sale.id} />}
        </>}</Read>
    </>;
}

export default function SalesPage({ recovery = false }) {
    const { id } = useParams();
    const { permissions } = useSyncExternalStore(subscribeSession, permissionState);
    const title = recovery ? 'Overdue recovery' : id ? 'Sale details' : 'Sales';
    return <AppLayout title={title}>
        <div className="max-w-4xl space-y-4 text-sm wrap-anywhere" key={JSON.stringify([sessionRevision(), permissions, recovery, id])}>
            <h1 className="text-xl font-semibold">{title}</h1>
            {id ? <Detail id={id} /> : <Directory recovery={recovery} />}
        </div>
    </AppLayout>;
}
