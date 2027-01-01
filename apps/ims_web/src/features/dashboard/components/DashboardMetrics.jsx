import { useEffect, useState, useSyncExternalStore } from 'react';
import apiRequest from '../../../services/api/apiClient.js';
import { getSession, permissionState, sessionRevision, subscribeSession } from '../../auth/utils/authSession.js';
import { dashboardAccess, dashboardMetrics } from '../metrics.js';

function Snapshot({ grants }) {
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState(null);
    useEffect(() => {
        let active = true;
        const access = dashboardAccess(getSession()?.user, grants.permissions);
        if (!access || permissionState() !== grants) return;
        apiRequest('/dashboard').then(data => {
            if (active && permissionState() === grants) setResult(dashboardMetrics(data, access));
        }).catch(error => {
            if (active && permissionState() === grants) setResult({ error: error.status === 403
                ? 'Dashboard access denied.' : 'Dashboard figures are unavailable.' });
        });
        return () => { active = false; };
    }, [attempt, grants]);

    return <section className="space-y-3" aria-label="Business overview">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-gray-800">Business overview</h2>
            {result && <button type="button" className="text-blue-700 hover:underline"
                onClick={() => { setResult(null); setAttempt(value => value + 1); }}>
                {result.error ? 'Retry' : 'Refresh'}
            </button>}
        </div>
        {!result ? <p role="status">Loading dashboard…</p> : result.error ? <p role="alert">{result.error}</p> : <>
            <p className="text-gray-500">Business date {result.businessDate} · Updated {new Date(result.asOf)
                .toLocaleTimeString('en-GB', { timeZone: 'Asia/Karachi' })} Karachi time</p>
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {result.cards.map(([label, value]) => <div key={label} className="rounded-md border border-gray-200 bg-white p-3">
                    <dt>{label}</dt><dd className="wrap-anywhere text-lg font-semibold tabular-nums">{value}</dd>
                </div>)}
            </dl>
            {result.recovery && <div className="overflow-x-auto">
                <h3 className="mb-2 font-semibold">Recovery workload</h3>
                {!result.recovery.length ? <p>No assigned workload.</p> : <table className="w-full text-left tabular-nums">
                    <thead><tr>{['Employee ID', 'Active sales', 'Overdue installments', 'Overdue amount'].map(label =>
                        <th key={label} className="p-2">{label}</th>)}</tr></thead>
                    <tbody>{result.recovery.map((row, index) => <tr key={index} className="border-t border-gray-200">
                        {row.map((cell, i) => <td key={i} className="p-2">{cell}</td>)}
                    </tr>)}</tbody>
                </table>}
            </div>}
        </>}
    </section>;
}

export default function DashboardMetrics() {
    const grants = useSyncExternalStore(subscribeSession, permissionState);
    const revision = useSyncExternalStore(subscribeSession, sessionRevision);
    const session = getSession();
    if (session?.restricted || !dashboardAccess(session?.user, grants.permissions)) return null;
    return <Snapshot key={JSON.stringify([revision, session.user.branchId, grants.permissions])} grants={grants} />;
}
