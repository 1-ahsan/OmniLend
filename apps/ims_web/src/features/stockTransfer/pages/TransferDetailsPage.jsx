import { useContext, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { TransferQueue, useTransfers } from '../hooks/useTransfers.js';
import TransferState from '../components/TransferState.jsx';
import TransferInfo from '../components/TransferInfo.jsx';
import TransferOperation from '../components/TransferOperation.jsx';
import DiscrepancyReport from '../components/DiscrepancyReport.jsx';

export default function TransferDetailsPage() {
    const { id } = useParams();
    const result = useTransfers('detail', { id });
    return (
        <AppLayout title="Transfer Details">
            <div className="space-y-4 text-sm text-gray-800 wrap-anywhere">
                <Link to=".." relative="path" className="text-blue-700">Back to list</Link>
                <Details key={id} result={result} />
            </div>
        </AppLayout>
    );
}

function Details({ result }) {
    const queue = useContext(TransferQueue);
    const [message, setMessage] = useState('');
    const record = result.data;
    function refresh(status) {
        setMessage(status ? 'Transfer updated · ' + status : '');
        queue.retry();
        result.retry();
    }
    return <>
        {message && <p role="status">{message}</p>}
        {!record ? <TransferState result={result} /> : <>
            <h1 className="text-xl font-semibold">{record.transferNumber}</h1>
            <TransferInfo record={record} />
            <DiscrepancyReport record={record} />
            <TransferOperation record={record} refresh={refresh} />
        </>}
    </>;
}
