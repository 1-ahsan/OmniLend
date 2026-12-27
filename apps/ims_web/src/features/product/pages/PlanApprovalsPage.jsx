import { useApprovalPage } from '../../approvals/hooks/useApprovalCount.js';
import { useContext, useState } from 'react';
import usePurchaseData from '../../purchase/hooks/usePurchaseData.js';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import { loadPlanPage } from '../services/installmentPlanService.js';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { ApprovalQueue } from '../utils/approvalQueue.js';
import InstallmentPlanDetails from '../components/InstallmentPlanDetails.jsx';
import PlanReviewDialog from '../components/PlanReviewDialog.jsx';
import { hasReviewPermission } from '../utils/planAccess.js';

export default function PlanApprovalsPage() {
    return (
        <AppLayout title="Plan Approvals">
            <PendingPlans />
        </AppLayout>
    );
}

function PendingPlans() {
    const { unavailable } = useContext(ApprovalQueue);
    if (unavailable) return <p role="status" className="text-sm text-gray-600">{unavailable}</p>;
    return <PlanList />;
}

function PlanList() {
    const { user, refresh } = useContext(ApprovalQueue);
    const [page, setPage] = useState(1);
    const actionable = hasReviewPermission(user, 'approve');
    const result = usePurchaseData(loadPlanPage, JSON.stringify([page, actionable]));
    const { data, error, retry } = result;
    useApprovalPage(ApprovalQueue, true, !actionable, result);
    const [selection, setSelection] = useState(null);
    const [notice, setNotice] = useState(null);

    const selected = data?.plans.find(plan => plan.id === selection?.plan.id);
    const stale = data && selection && (!selected || selected.updatedAt !== selection.plan.updatedAt);

    function complete(message) {
        const action = selection.action === 'approve' ? 'approved' : 'rejected';
        setNotice({ error: Boolean(message), text: message || `Plan ${action}.` });
        setSelection(null);
        // If navigation closed this list while saving, refresh its persistent badge.
        refresh();
        if (!message && data?.plans.length === 1 && page > 1) setPage(page - 1);
        else retry();
    }

    return (
        <section className="space-y-4 text-sm text-gray-700">
            <h1 className="text-lg font-semibold text-gray-900">Pending installment plans</h1>
            {data && !actionable && <p role="status">Rejection access only. These plans are excluded from your approval count.</p>}
            {notice && (
                <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'text-red-600' : 'text-green-700'}>
                    {notice.text}
                </p>
            )}
            {error ? (
                <p role="alert" className="text-red-600">
                    {error} <button onClick={retry} className="ml-2 text-blue-600 hover:underline">Retry</button>
                </p>
            ) : !data ? (
                <p role="status">Loading pending plans…</p>
            ) : !data.plans.length ? (
                <p role="status">{page > 1 ? 'No plans on this page.' : 'No plans are awaiting approval in your branch.'}</p>
            ) : (
                <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
                    {data.plans.map(plan => (
                        <li key={plan.id} className="p-4">
                            <dl className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                                {[
                                    ['Product', plan.productName],
                                    ['Plan', plan.name],
                                    ['Base amount', plan.baseAmount],
                                    ['Monthly installment', plan.monthlyInstallment],
                                    ['Installments', plan.noOfInstallments],
                                    ['Created by', plan.createdByFullName || '—'],
                                    ['Latest submission', new Date(plan.updatedAt).toLocaleString()],
                                ].map(([label, value]) => (
                                    <div key={label} className={label === 'Installments' ? 'sm:col-span-2' : ''}>
                                        <dt className="text-gray-500">{label}</dt>
                                        <dd className="wrap-anywhere text-gray-900">{value}</dd>
                                    </div>
                                ))}
                            </dl>
                            <div className="mt-3 flex flex-wrap gap-5 font-medium">
                                <button className="text-blue-600 hover:underline" onClick={() => setSelection({ plan, action: 'view' })}>View</button>
                                {plan.approvalStatus === 'pending' && ['approve', 'reject'].map(action =>
                                    hasReviewPermission(user, action) && (
                                        <button
                                            key={action}
                                            className={action === 'approve' ? 'text-green-700 hover:underline' : 'text-red-600 hover:underline'}
                                            onClick={() => setSelection({ plan, action })}
                                        >
                                            {action === 'approve' ? 'Approve' : 'Reject'}
                                        </button>
                                    )
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {data && <Pages page={page} setPage={setPage} pagination={data.pagination} />}
            {stale && <p role="alert">The selected plan changed or left this queue. Review the latest data.</p>}
            {!stale && (selection?.action === 'view' ? (
                <InstallmentPlanDetails details={selection.plan} productName={selection.plan.productName} onClose={() => setSelection(null)} />
            ) : selection && hasReviewPermission(user, selection.action) && (
                <PlanReviewDialog {...selection} onCancel={() => setSelection(null)} onComplete={complete} />
            ))}
        </section>
    );
}
