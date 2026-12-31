import ParticipantCorrection from '../components/ParticipantCorrection.jsx';
import { canOpen } from '../../auth/utils/portalAccess.js';
import { useLocation, useParams } from 'react-router-dom';
import { BackLink, RecordLink } from '../../../shared/components/RecordLink.jsx';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { directoryPath, homePath } from '../../../shared/utils/navigation.js';
import { sessionRevision } from '../../auth/utils/authSession.js';
import usePersons from '../../person/utils/usePersons.js';
import { getDraft } from '../services/saleDraftService.js';

function Participant({ label, person }) {
    return <div className="space-y-1 border-b border-gray-200 py-3">
        <h2 className="font-semibold">{label}</h2>
        <ParticipantCorrection person={person} />
        <p>{person.id ? 'Existing Person' : 'Provisional'} · {person.phone}</p>
    </div>;
}

function Details({ id }) {
    const { loading, data, error } = usePersons(getDraft, id);
    if (loading) return <p role="status">Loading sale draft…</p>;
    if (error) return <p role="alert">{error}</p>;
    return <>
        <h1 className="text-xl font-semibold">{data.number} · Version {data.version}</h1>
        <p>Created {new Date(data.createdAt).toLocaleString()} · Updated {new Date(data.updatedAt).toLocaleString()}</p>
        {canOpen('sale-drafts/:id/edit') && <RecordLink className="text-blue-700"
            to={homePath() + '/sale-drafts/' + data.id + '/edit'}>Edit participants</RecordLink>}
        <RecordLink className="block text-blue-700" to={homePath() + "/sale-drafts/" + data.id + "/commercial"}>Commercial terms</RecordLink>
        {data.buyer ? <Participant label="Buyer" person={data.buyer} /> : <p>No buyer selected.</p>}
        {data.guarantors.length ? data.guarantors.map((person, index) =>
            <Participant key={index} label={'Guarantor ' + (index + 1)} person={person} />) : <p>No guarantors.</p>}
    </>;
}

export default function SaleDraftDetailsPage() {
    const { id } = useParams();
    const { state } = useLocation();
    return <AppLayout title="Sale draft">
        <div className="space-y-4 text-sm">
            <BackLink fallback={directoryPath('sale-drafts')} />
            {state?.savedDraft && <p role="status">Draft saved.</p>}
            <Details key={sessionRevision() + ':' + id} id={id} />
        </div>
    </AppLayout>;
}
