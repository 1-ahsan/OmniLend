import { useRef, useState } from 'react';
import PlanDialog from './PlanDialog.jsx';
import { parseAmount, formatTotal } from '../utils/planAmounts.js';

const fields = [
    ['name', 'Plan name', 'text'],
    ['baseAmount', 'Down payment', 'decimal'],
    ['monthlyInstallment', 'Monthly installment', 'decimal'],
    ['noOfInstallments', 'Number of installments', 'numeric'],
];

export default function InstallmentPlanForm({
    initialValues = {},
    title = 'Add Installment Plan',
    submitLabel = 'Create',
    notice,
    onSubmit,
    onCancel,
}) {
    const submitting = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [values, setValues] = useState(() => Object.fromEntries(
        fields.map(([key]) => [key, String(initialValues[key] ?? '')])
    ));

    const name = values.name.trim();
    const base = parseAmount(values.baseAmount);
    const monthly = parseAmount(values.monthlyInstallment);
    const count = Number(values.noOfInstallments);
    const validCount = /^\d+$/.test(values.noOfInstallments) && Number.isSafeInteger(count) && count > 0;

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting.current) return;
        if (!name || name.length > 150) return setError('Enter a plan name of 1–150 characters.');
        if (!base || !monthly) return setError('Enter positive amounts with up to two decimal places.');
        if (!validCount) return setError('Enter a positive whole number of installments.');

        submitting.current = true;
        setBusy(true);
        setError('');
        try {
            await onSubmit({
                name,
                baseAmount: base.amount,
                monthlyInstallment: monthly.amount,
                noOfInstallments: count,
            });
        } catch (error) {
            setError(error.message || 'Unable to save the plan.');
        } finally {
            submitting.current = false;
            setBusy(false);
        }
    }

    return (
        <PlanDialog title={title} onCancel={() => {
            if (!submitting.current) onCancel();
        }}>
            {notice && <p className="mb-4 text-sm text-gray-600">{notice}</p>}
            <form onSubmit={handleSubmit}>
                <fieldset disabled={busy} className="space-y-4 text-sm text-gray-700">
                    {fields.map(([key, label, mode]) => (
                        <label key={key} className="block">
                            {label}
                            <input
                                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2"
                                inputMode={mode}
                                required
                                value={values[key]}
                                onChange={event => {
                                    setValues({ ...values, [key]: event.target.value });
                                    setError('');
                                }}
                            />
                        </label>
                    ))}
                    <label className="block">
                        Total payable
                        <input
                            readOnly
                            className="mt-1 w-full rounded-md border border-gray-200 bg-gray-50 px-3 py-2"
                            value={validCount ? formatTotal(base, monthly, count) : ''}
                        />
                    </label>
                    {error && <p role="alert" className="text-red-600">{error}</p>}
                    <div className="flex justify-end gap-3">
                        <button type="button" onClick={onCancel} className="rounded-md border border-gray-300 px-4 py-2">
                            Cancel
                        </button>
                        <button type="submit" className="rounded-md bg-blue-600 text-white px-4 py-2 hover:bg-blue-700 disabled:opacity-50">
                            {busy ? 'Saving...' : submitLabel}
                        </button>
                    </div>
                </fieldset>
            </form>
        </PlanDialog>
    );
}
