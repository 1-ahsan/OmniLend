import { BackLink } from '../../../shared/components/RecordLink.jsx';
import { useSavedRecord } from '../../../shared/hooks/useDirectoryState.js';
import { directoryPath } from '../../../shared/utils/navigation.js';
import { useCallback, useRef, useState } from 'react';
import { useBeforeUnload, useBlocker } from 'react-router-dom';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import { fields, validateVendor } from '../validation/vendor.js';
import { registerVendor, updateVendor } from '../services/vendorService.js';

export default function VendorForm({ title, vendor }) {
    const savedRecord = useSavedRecord('vendors');
    const initial = Object.fromEntries(fields.map(({ key }) => [key, vendor?.[key] ?? '']));
    const [input, setInput] = useState(initial);
    const [errors, setErrors] = useState({});
    const [failure, setFailure] = useState('');
    const [saving, setSaving] = useState(false);
    const submitted = useRef(false);
    const submitting = useRef(false);
    const dirty = fields.some(({ key }) => input[key] !== initial[key]);
    const blocker = useBlocker(() => !submitted.current && (dirty || saving));
    useBeforeUnload(useCallback(event => {
        if (dirty || saving) {
            event.preventDefault();
            event.returnValue = true;
        }
    }, [dirty, saving]));

    async function submit(event) {
        event.preventDefault();
        if (submitting.current) return;
        const { values, errors } = validateVendor(input, vendor);
        setErrors(errors);
        setFailure('');
        if (Object.keys(errors).length) return;
        if (vendor && !Object.keys(values).length) {
            setFailure('No changes to save.');
            return;
        }
        submitting.current = true;
        setSaving(true);
        try {
            const saved = vendor
                ? await updateVendor(vendor.id, values)
                : await registerVendor(values);
            submitted.current = true;
            savedRecord(saved.id, vendor, vendor ? 'Vendor updated successfully.' : 'Vendor registered successfully.');
        } catch (error) {
            submitting.current = false;
            setFailure(error.message);
            setSaving(false);
        }
    }

    return (
        <form noValidate onSubmit={submit} className="max-w-3xl space-y-5 text-sm">
            <h1 className="text-xl font-semibold text-gray-800">{title}</h1>
            <p className="text-gray-500">Fields marked * are required.</p>
            <div className="grid gap-5 rounded-lg border border-gray-200 bg-white p-5 sm:grid-cols-2">
                {fields.map(({ key, label, type, required }) => {
                    const Input = ['address', 'notes'].includes(key) ? 'textarea' : 'input';
                    return (
                        <div key={key} className={Input === 'textarea' ? 'sm:col-span-2' : 'min-w-0'}>
                            <label htmlFor={key} className="font-medium text-gray-700">{label}{required ? ' *' : ' (optional)'}</label>
                            <Input id={key} name={key} type={type} required={required} disabled={saving}
                                value={input[key]} aria-invalid={Boolean(errors[key])}
                                aria-describedby={errors[key] ? key + '-error' : undefined}
                                onChange={event => {
                                    setInput({ ...input, [key]: event.target.value });
                                    setErrors({ ...errors, [key]: undefined });
                                    setFailure('');
                                }}
                                onBlur={() => setErrors(current => ({ ...current, [key]: validateVendor(input, vendor).errors[key] }))}
                                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 aria-invalid:border-red-600" />
                            {errors[key] && <p id={key + '-error'} className="mt-1 text-red-700">{errors[key]}</p>}
                        </div>
                    );
                })}
            </div>
            {failure && <p role="alert" className="text-red-700">{failure}</p>}
            <div className="flex justify-end gap-3">
                <BackLink className="rounded-md border border-gray-300 px-4 py-2" fallback={vendor ? '..' : directoryPath('vendors')}>Cancel</BackLink>
                <button type="submit" disabled={saving || (vendor && !dirty)}
                    className="rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50">
                    {saving ? 'Saving…' : vendor ? 'Save Changes' : title}
                </button>
            </div>
            {blocker.state === 'blocked' && (
                <PlanDialog title={saving ? 'Saving vendor' : 'Discard unsaved changes?'} onCancel={blocker.reset}>
                    <div className="flex justify-end gap-4 text-sm">
                        <button type="button" onClick={blocker.reset}>Stay</button>
                        {!saving && <button type="button" className="text-red-700" onClick={blocker.proceed}>Discard changes</button>}
                    </div>
                </PlanDialog>
            )}
        </form>
    );
}
