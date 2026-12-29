import { useEffect, useState, useSyncExternalStore } from 'react';
import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { homePath, validReference } from '../../../shared/utils/navigation.js';
import { permissionState, subscribeSession } from '../../auth/utils/authSession.js';
import { canOpen } from '../../auth/utils/portalAccess.js';
import { correctionStatus } from '../../person/services/correctionService.js';
import { allowed } from '../../person/utils/correction.js';
import usePersons from '../../person/utils/usePersons.js';

function Status({ id }) {
    const { data, loading, error } = usePersons(correctionStatus, id);
    if (loading) return <p role="status">Checking correction status…</p>;
    if (error || !data) return <p>Correction status unavailable.</p>;
    return data.hasPendingCorrection
        ? <p role="status" className="font-medium text-amber-800">Pending Person correction blocks sale approval.</p>
        : <p className="text-gray-600">No pending Person correction.</p>;
}

function PermanentParticipant({ person }) {
    useSyncExternalStore(subscribeSession, permissionState);
    const [revision, refresh] = useState(0);
    const valid = validReference(person.id);
    const check = valid && allowed('status');
    useEffect(() => {
        if (!check) return;
        const update = () => refresh(value => value + 1);
        window.addEventListener('focus', update);
        return () => window.removeEventListener('focus', update);
    }, [check]);
    return <>
        <RecordLink className="text-blue-700"
            to={valid && canOpen('persons/:id') ? homePath() + '/persons/' + person.id : null}>
            {person.name}
        </RecordLink>
        {check ? <Status key={person.id + ':' + revision} id={person.id} /> : <p>Correction status unavailable.</p>}
    </>;
}

export default function ParticipantCorrection({ person }) {
    return person.kind === 'existing' ? <PermanentParticipant person={person} /> : <p>{person.name}</p>;
}
