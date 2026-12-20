import { useEffect, useState } from 'react';
import installmentPlanService from '../services/installmentPlanService.js';
import { parseAmount, formatTotal } from '../utils/planAmounts.js';
import PlanDialog from './PlanDialog.jsx';
import PlanStatus from './PlanStatus.jsx';

function formatDate(value) {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime()) ? date.toLocaleString() : '—';
}

function PlanFields({ plan, productName }) {
    const total = formatTotal(
        parseAmount(String(plan.baseAmount)),
        parseAmount(String(plan.monthlyInstallment)),
        Number(plan.noOfInstallments)
    );
    const fields = [
        ['Plan name', plan.name],
        ['Product name', productName],
        ['Down payment', plan.baseAmount],
        ['Monthly installment', plan.monthlyInstallment],
        ['Number of installments', plan.noOfInstallments],
        ['Total payable', total || '—'],
        ['Approval status', <PlanStatus key="status" value={plan.approvalStatus} />],
        ['Created', formatDate(plan.createdAt)],
        ['Last updated', formatDate(plan.updatedAt)],
    ];

    if (plan.approvedAt) fields.push(['Approved', formatDate(plan.approvedAt)]);
    if (plan.approvalStatus?.toLowerCase() === 'rejected') {
        fields.push(['Rejection reason', plan.rejectionReason || 'No reason provided.']);
    }

    return (
        <dl className="space-y-3 text-sm">
            {fields.map(([label, value]) => (
                <div key={label} className="grid grid-cols-2 gap-3">
                    <dt className="text-gray-500">{label}</dt>
                    <dd className="whitespace-pre-wrap wrap-anywhere text-gray-800">{value ?? '—'}</dd>
                </div>
            ))}
        </dl>
    );
}

export default function InstallmentPlanDetails({ planId, productName, onClose }) {
    const [plan, setPlan] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        installmentPlanService.getPlanById(planId)
            .then(({ data }) => {
                if (!data) throw new Error('Installment plan not found.');
                if (active) setPlan(data);
            })
            .catch(error => {
                if (active) setError(error.message || 'Unable to load installment plan.');
            });

        return () => { active = false; };
    }, [planId]);

    return (
        <PlanDialog title="Installment Plan Details" onCancel={onClose}>
            {error ? (
                <p role="alert" className="text-sm text-red-600">{error}</p>
            ) : plan ? (
                <PlanFields plan={plan} productName={productName} />
            ) : (
                <p role="status" className="text-sm text-gray-500">Loading plan details...</p>
            )}
            <div className="mt-5 flex justify-end">
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                    Close
                </button>
            </div>
        </PlanDialog>
    );
}
