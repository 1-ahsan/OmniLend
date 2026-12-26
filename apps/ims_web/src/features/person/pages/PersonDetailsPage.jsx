import { useLocation, useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { BackLink } from '../../../shared/components/RecordLink.jsx';
import { directoryPath } from '../../../shared/utils/navigation.js';
import { sessionRevision } from '../../auth/utils/authSession.js';
import PersonProfile from '../components/PersonProfile.jsx';
import { getPerson } from '../services/personService.js';
import usePersons from '../utils/usePersons.js';

function Details({ id }) {
    const { loading, error, data } = usePersons(getPerson, id);
    if (loading) return <p role="status">Loading person…</p>;
    if (error) return <p role="alert" className="text-red-700">{error}</p>;
    return <PersonProfile person={data} />;
}

export default function PersonDetailsPage() {
    const { id } = useParams();
    const location = useLocation();
    return <AppLayout title="Person details">
        <div className="space-y-5 text-sm">
            <BackLink fallback={directoryPath('persons')} />
            <Details key={[sessionRevision(), location.key, id].join('-')} id={id} />
        </div>
    </AppLayout>;
}
