import { useCallback, useState } from 'react';
import PersonCorrection from '../components/PersonCorrection.jsx';
import { allowed } from '../utils/correction.js';
import { useLocation, useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { BackLink } from '../../../shared/components/RecordLink.jsx';
import { directoryPath } from '../../../shared/utils/navigation.js';
import { sessionRevision } from '../../auth/utils/authSession.js';
import PersonProfile from '../components/PersonProfile.jsx';
import { getPerson } from '../services/personService.js';
import usePersons from '../utils/usePersons.js';

function Details({ id, refresh }) {
    const { loading, error, data } = usePersons(getPerson, id);
    if (loading) return <p role="status">Loading person…</p>;
    if (error) return <p role="alert" className="text-red-700">{error}</p>;
    return <>
        <PersonProfile person={data} />
        {['status', 'create', 'view'].some(allowed) && <PersonCorrection person={data} refresh={refresh} />}
    </>;
}

function Profile({ id }) {
    const [notice, setNotice] = useState({ revision: 0 });
    const refresh = useCallback((message, failed) => {
        setNotice(previous => ({ message, failed, revision: previous.revision + 1 }));
    }, []);
    return <>
        {notice.message && <p role={notice.failed ? 'alert' : 'status'}>{notice.message}</p>}
        <Details key={notice.revision} id={id} refresh={refresh} />
    </>;
}

export default function PersonDetailsPage() {
    const { id } = useParams();
    const location = useLocation();
    return <AppLayout title="Person details">
        <div className="space-y-5 text-sm">
            <BackLink fallback={directoryPath('persons')} />
            <Profile key={[sessionRevision(), location.key, id].join('-')} id={id} />
        </div>
    </AppLayout>;
}
