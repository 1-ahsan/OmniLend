import { useLocation, useParams } from 'react-router-dom';
import { BackLink, RecordLink } from '../../../shared/components/RecordLink.jsx';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { directoryPath, homePath } from '../../../shared/utils/navigation.js';
import { sessionRevision } from '../../auth/utils/authSession.js';
import { MaskedPerson } from '../../person/components/PersonProfile.jsx';
import usePersons from '../../person/utils/usePersons.js';
import { getCustomer } from '../services/customerService.js';

function Customer({ id }) {
    const { data, loading, error } = usePersons(getCustomer, id);
    if (loading) return <p role="status">Loading customer…</p>;
    if (error) return <p role="alert" className="text-red-700">{error}</p>;
    return <>
        <MaskedPerson person={data.person} />
        <p className="wrap-anywhere">Customer ID — {data.id}</p>
        <p>Established {new Date(data.establishedAt).toLocaleDateString()}</p>
        <RecordLink className="text-blue-700" to={homePath() + '/persons/' + data.person.id}>View Person</RecordLink>
    </>;
}

export default function CustomerDetailsPage() {
    const { id } = useParams();
    const location = useLocation();
    return <AppLayout title="Customer details">
        <div className="space-y-4 text-sm">
            <BackLink fallback={directoryPath('customers')} />
            <Customer key={[sessionRevision(), location.key, id].join('-')} id={id} />
        </div>
    </AppLayout>;
}
