import { useSelection } from '../../../shared/hooks/useDirectoryState.js';
import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { canOpen } from '../../auth/utils/portalAccess.js';
import PurchaseList from '../components/PurchaseList.jsx';
import { Plus } from 'lucide-react';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';

export default function PurchasesPage() {
    const state = useSelection();
    return (
        <AppLayout title="Purchases">
            <div className="space-y-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-xl font-semibold text-gray-800">Purchases</h1>
                        <p className="mt-1 text-gray-500">Review supplier invoices and purchases by branch.</p>
                    </div>
                    {canOpen('purchases/new') && <RecordLink to="new" className="flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700">
                        <Plus size={17} /> New Purchase
                    </RecordLink>}
                </div>
                <PurchaseList vendorId={state?.vendorId} />
            </div>
        </AppLayout>
    );
}
