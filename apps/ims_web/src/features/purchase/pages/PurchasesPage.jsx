import PurchaseList from '../components/PurchaseList.jsx';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';

export default function PurchasesPage() {
    return (
        <AppLayout title="Purchases">
            <div className="space-y-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-xl font-semibold text-gray-800">Purchases</h1>
                        <p className="mt-1 text-gray-500">Review supplier invoices and purchases by branch.</p>
                    </div>
                    <Link to="new" className="flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700">
                        <Plus size={17} /> New Purchase
                    </Link>
                </div>
                <PurchaseList />
            </div>
        </AppLayout>
    );
}
