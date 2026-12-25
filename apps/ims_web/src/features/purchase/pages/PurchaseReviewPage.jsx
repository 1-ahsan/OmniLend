import { useContext, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import DecisionDialog from '../../../shared/components/DecisionDialog.jsx';
import PurchaseInfo from '../components/PurchaseInfo.jsx';
import usePurchaseData from '../hooks/usePurchaseData.js';
import { PurchaseQueue, canDecide, decide, loadReview } from '../utils/purchaseQueue.js';
import { displayAmount } from '../../vendorPayment/utils/allocations.js';

export default function PurchaseReviewPage() {
    const { id } = useParams();
    return <AppLayout title="Purchase Review"><Review key={id} id={id} /></AppLayout>;
}

function Review({ id }) {
    const queue = useContext(PurchaseQueue);
    const { data, error, loading, retry } = usePurchaseData(loadReview, id);
    const [action, setAction] = useState('');
    const [notice, setNotice] = useState(null);

    function complete(conflict, result) {
        setNotice({ conflict, message: conflict || result?.message });
        setAction('');
        queue.retry();
        retry();
    }

    return (
        <section className="space-y-4 text-sm">
            <Link to=".." relative="path" className="text-blue-700">Back to Purchase Approvals</Link>
            {notice?.message && <p role={notice.conflict ? 'alert' : 'status'}>{notice.message}</p>}
            {loading && <p role="status">Loading purchase…</p>}
            {error && <p role="alert">{error}</p>}
            {data && <>
                <h1 className="text-xl font-semibold wrap-anywhere">Purchase {data.reference || data.id}</h1>
                <PurchaseInfo purchase={data} />
                <div className="flex justify-end gap-3">
                    {(queue.status === 403 ? ['reject'] : ['reject', 'approve']).map(value => canDecide(data, value) && (
                        <button key={value} type="button" onClick={() => setAction(value)}
                            className={`rounded-md px-4 py-2 text-white ${value === 'approve' ? 'bg-green-700' : 'bg-red-700'}`}>
                            {value === 'approve' ? 'Approve' : 'Reject'}
                        </button>
                    ))}
                </div>
                {action && !(action === 'approve' && queue.status === 403) && <DecisionDialog subject="Purchase" action={action}
                    description={`${data.reference || data.id} · Total ${displayAmount(data.totalAmount)}`}
                    onCancel={() => setAction('')} onComplete={complete}
                    decide={reason => decide(data, action, reason)} />}
            </>}
        </section>
    );
}
