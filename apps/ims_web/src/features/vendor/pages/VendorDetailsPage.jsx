import { directoryPath, validReference } from '../../../shared/utils/navigation.js';
import { BackLink, RecordLink } from '../../../shared/components/RecordLink.jsx';
import { canOpen } from '../../auth/utils/portalAccess.js';
import ReturnHistory from '../../purchaseReturn/components/ReturnHistory.jsx';
import { useRef, useState } from 'react';
import { hasPermission, getSession } from '../../auth/utils/authSession.js';
import PlanDialog from '../../product/components/PlanDialog.jsx';
import { changeVendorStatus } from '../services/vendorService.js';
import { useLocation } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import VendorFinances from '../../vendorPayment/components/VendorFinances.jsx';
import VendorRecord from '../components/VendorRecord.jsx';

export default function VendorDetailsPage() {
    const { state } = useLocation();
    const canToggle = vendor => hasPermission(vendor.isActive ? 'vendor:deactivate' : 'vendor:reactivate');
    const manager = getSession()?.user.accountType === 'tenant_manager';
    const [confirm, setConfirm] = useState(false);
    const [saving, setSaving] = useState(false);
    const [failure, setFailure] = useState('');
    const [notice, setNotice] = useState(state?.notice || '');
    const submitting = useRef(false);

    async function changeStatus(vendor, refresh) {
        if (!manager || !canToggle(vendor) || submitting.current) return;
        submitting.current = true;
        setSaving(true);
        setFailure('');
        setNotice('');
        try {
            const saved = await changeVendorStatus(vendor.id, !vendor.isActive);
            setNotice(saved.isActive ? 'Vendor reactivated.' : 'Vendor deactivated.');
            setConfirm(false);
            refresh();
        } catch (error) {
            setFailure(error.message);
        } finally {
            submitting.current = false;
            setSaving(false);
        }
    }

    return (
        <AppLayout title="Vendor Details">
            <VendorRecord>
                {(vendor, refresh) => (
                    <div className="space-y-5 text-sm wrap-anywhere">
                        {notice && <p role="status" className="text-green-700">{notice}</p>}
                        <div className="flex flex-wrap justify-between gap-3 text-blue-700">
                            <BackLink fallback={directoryPath('vendors')} />
                            {manager && hasPermission('vendor:update') && <RecordLink to="edit">Edit Vendor</RecordLink>}
                        </div>
                        <h1 className="text-xl font-semibold text-gray-800">{vendor.name}</h1>
                        <div className="grid gap-4 md:grid-cols-2">
                            {[
                                ['Vendor code', vendor.vendorCode],
                                ['Vendor status', vendor.isActive ? 'Active' : 'Inactive'],
                                ['Business information', [vendor.address, vendor.city].filter(Boolean).join('\n')],
                                ['Contact information', [vendor.contactPerson, vendor.phone, vendor.alternatePhone, vendor.email].filter(Boolean).join('\n')],
                                ['CNIC / NTN', vendor.cnicNtn || 'Not provided'],
                                ['Notes', vendor.notes || 'No notes'],
                            ].map(([heading, content]) => (
                                <section key={heading} className="min-w-0 rounded-lg border border-gray-200 bg-white p-5">
                                    <h2 className="font-semibold text-gray-800">{heading}</h2>
                                    <p className="mt-2 whitespace-pre-line text-gray-600">{content}</p>
                                </section>
                            ))}
                        </div>
                        {manager && canToggle(vendor) && (
                            <button className="rounded-md border border-gray-300 px-4 py-2"
                                onClick={() => { setFailure(''); setConfirm(true); }}>
                                {vendor.isActive ? 'Deactivate Vendor' : 'Reactivate Vendor'}
                            </button>
                        )}
                        {canOpen('purchases') && validReference(vendor.id) &&
                            <RecordLink className="text-blue-700" to={directoryPath('purchases')} state={{ vendorId: vendor.id }}>
                                View vendor purchases
                            </RecordLink>}
                        {canOpen('purchase-returns') && <ReturnHistory key={'returns-' + vendor.id} kind="vendor" id={vendor.id} />}
                        <VendorFinances key={vendor.id} vendorId={vendor.id} />
                        {manager && canToggle(vendor) && confirm && (
                            <PlanDialog title={vendor.isActive ? 'Deactivate Vendor' : 'Reactivate Vendor'}
                                onCancel={() => { if (!saving) setConfirm(false); }}>
                                <div className="space-y-4 text-sm">
                                    <p>{vendor.isActive ? 'Deactivate' : 'Reactivate'} {vendor.name}?</p>
                                    {failure && <p role="alert" className="text-red-700">{failure}</p>}
                                    <div className="flex justify-end gap-3">
                                        <button disabled={saving} onClick={() => setConfirm(false)}
                                            className="rounded-md border border-gray-300 px-4 py-2">Cancel</button>
                                        <button disabled={saving} onClick={() => changeStatus(vendor, refresh)}
                                            className={`rounded-md px-4 py-2 text-white disabled:opacity-50 ${vendor.isActive ? 'bg-red-600' : 'bg-blue-600'}`}>
                                            {saving ? 'Saving…' : vendor.isActive ? 'Deactivate' : 'Reactivate'}
                                        </button>
                                    </div>
                                </div>
                            </PlanDialog>
                        )}
                    </div>
                )}
            </VendorRecord>
        </AppLayout>
    );
}
