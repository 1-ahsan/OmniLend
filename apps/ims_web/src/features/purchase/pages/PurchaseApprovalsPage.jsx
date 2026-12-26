import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import PurchaseList from '../components/PurchaseList.jsx';

export default function PurchaseApprovalsPage() {
    return (
        <AppLayout title="Purchase Approvals">
            <section className="space-y-4 text-sm">
                <h1 className="text-xl font-semibold text-gray-800">Purchase Approvals</h1>
                <PurchaseList approvals />
            </section>
        </AppLayout>
    );
}
