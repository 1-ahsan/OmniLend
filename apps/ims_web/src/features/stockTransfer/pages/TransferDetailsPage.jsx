import { directoryPath } from '../../../shared/utils/navigation.js';
import { BackLink } from '../../../shared/components/RecordLink.jsx';
import { useContext, useState } from 'react';
import { useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { TransferQueue, useTransfers } from '../hooks/useTransfers.js';
import TransferState from '../components/TransferState.jsx';
import TransferInfo from '../components/TransferInfo.jsx';
import TransferOperation from '../components/TransferOperation.jsx';
import DiscrepancyReport from '../components/DiscrepancyReport.jsx';

export default function TransferDetailsPage({ approvals = false }) {
    const { id } = useParams();
    const result = useTransfers('detail', { id });
    return (
        <AppLayout title="Transfer Details">
            <div className="space-y-4 text-sm text-gray-800 wrap-anywhere">
                <BackLink fallback={approvals ? directoryPath('stock-transfer-approvals') : directoryPath('stock-transfers')} />
                <Details key={id} result={result} />
            </div>
        </AppLayout>
    );
}

function Details({ result }) {
    const queue = useContext(TransferQueue);
    const [message, setMessage] = useState('');
    const record = result.data;
    function refresh(status, conflict = false) {
        setMessage(conflict ? 'Transfer changed. Review the latest record before trying again.'
            : status ? 'Transfer updated · ' + status : '');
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
