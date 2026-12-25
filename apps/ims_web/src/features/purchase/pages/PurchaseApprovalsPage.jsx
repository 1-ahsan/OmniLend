import { useContext } from 'react';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import PurchaseList from '../components/PurchaseList.jsx';
import { PurchaseQueue } from '../utils/purchaseQueue.js';

export default function PurchaseApprovalsPage() {
    return <AppLayout title="Purchase Approvals"><Queue /></AppLayout>;
}

function Queue() {
    const { data } = useContext(PurchaseQueue);
    if (data === null) return <p role="status">A branch assignment is required to review purchases.</p>;
    return (
        <section className="space-y-4 text-sm">
            <h1 className="text-xl font-semibold text-gray-800">Purchase Approvals</h1>
            <PurchaseList approvals />
        </section>
    );
}
