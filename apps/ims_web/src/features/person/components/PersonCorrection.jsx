import { useCallback, useState } from 'react';
import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { directoryPath } from '../../../shared/utils/navigation.js';
import { allowed } from '../utils/correction.js';
import { correctionStatus } from '../services/correctionService.js';
import usePersons from '../utils/usePersons.js';
import CorrectionDialog from './CorrectionDialog.jsx';

function Status({ person, start }) {
    const { loading, error, data } = usePersons(correctionStatus, person.id);
    if (loading) return <p role="status">Checking corrections…</p>;
    if (error) return <p role="alert">{error}</p>;
    if (data.hasPendingCorrection) return <p>A pending correction blocks sale approval.</p>;
    if (data.personVersion !== person.version) return <p>Profile changed. Refresh before continuing.</p>;
    return <><p>No pending correction.</p>{allowed('create') && <button className="text-blue-700" onClick={start}>Request correction</button>}</>;
}

export default function PersonCorrection({ person, refresh }) {
    const [open, setOpen] = useState(false);
    const finish = useCallback((message, failed) => {
        setOpen(false);
        if (message) refresh(message, failed);
    }, [refresh]);
    return <section className="space-y-2">
        <h2 className="font-semibold">Corrections</h2>
        {allowed('status') && <Status person={person} start={() => setOpen(true)} />}
        <div className="flex flex-wrap gap-4 text-blue-700">
            {!allowed('status') && allowed('create') && <button onClick={() => setOpen(true)}>Request correction</button>}
            {allowed('view') && <RecordLink to={directoryPath('person-corrections')}>Branch corrections</RecordLink>}
        </div>
        {open && allowed('create') && <CorrectionDialog row={person} mode="create" finish={finish} />}
    </section>;
}
