import { validReference } from '../../shared/utils/navigation.js';
import { hasPermission } from '../auth/utils/authSession.js';
import { canOpen } from '../auth/utils/portalAccess.js';
import usePurchaseData from '../purchase/hooks/usePurchaseData.js';
import Picker, { field, Read } from '../sales/Picker.jsx';
import { amount } from '../sales/sales.js';
import { actor, balance, manager, operators } from './reads.js';
import { cashActions } from './actions.js';
import Actions from './Actions.jsx';

export function Balance({ cash, operatorId, children }) {
    const result = usePurchaseData(balance, JSON.stringify([cash, operatorId]));
    return <section className="space-y-2 rounded-md border border-gray-200 bg-white p-3">
        <h2 className="font-semibold">{operatorId ? 'Selected Operator' : 'My cash'} · {cash ? 'Custody' : 'Before reservations'}</h2>
        <Read result={result}>{data => <>
            {cash ? <p>Held {amount(data.custody)} · Reserved {amount(data.reserved)} · Available {amount(data.available)}</p>
                : <p>{amount(data.amount)}</p>}
            {children?.(data)}
        </>}</Read>
    </section>;
}

export function CurrentBalances({ operatorId }) {
    return <>
        {canOpen('payments') && (!manager() || operatorId) && <Balance cash={false} operatorId={operatorId} />}
        {canOpen('cash-handovers') && <Balance cash />}
        {manager() && operatorId && canOpen('cash-handovers') && <Balance cash operatorId={operatorId} />}
    </>;
}

export function Counterparty({ cash, selected, choose, refresh }) {
    const counterpart = selected?.id || '';
    const isManager = manager();
    const create = cash && cashActions(null).length > 0;
    if (!isManager && !create) return <CurrentBalances />;
    return <>
        {cash && isManager && validReference(actor().employeeId) && <details>
            <summary className="cursor-pointer text-blue-700">Show my Manager employee ID for a first handover</summary>
            <p className="select-all font-mono">{actor().employeeId}</p>
        </details>}
        {cash && !isManager && <p>For a first handover, ask your Manager for the employee ID shown on their Cash handovers page.
            They can also request the handover directly.</p>}
        {isManager && canOpen('cash-handovers') && <Balance cash />}
        {isManager && hasPermission('employee:view') && <Picker label="Branch Operator" load={operators}
            selected={selected?.name ? selected : null} choose={choose} />}
        <label className="block">{isManager ? 'Operator' : 'Manager'} employee ID
            <input className={field + ' block w-full'} value={counterpart} autoComplete="off" spellCheck={false}
                onChange={event => { choose({ id: event.target.value.trim().toLowerCase() }); }} />
        </label>
        <p>Select an employee from history or enter their employee UUID. Account IDs cannot be used.</p>
        {counterpart && !validReference(counterpart) && <p role="alert">Enter a valid employee UUID.</p>}
        {counterpart === actor().employeeId && <p role="alert">Select a different employee.</p>}
        {(!isManager || (validReference(counterpart) && counterpart !== actor().employeeId)) && <>
            {canOpen('payments') && <Balance cash={false} operatorId={isManager ? counterpart : undefined} />}
            {canOpen('cash-handovers') && <Balance cash operatorId={isManager ? counterpart : undefined}>
                {data => create && validReference(counterpart) && counterpart !== actor().employeeId && <Actions actions={cashActions(null)}
                    counterpart={counterpart} name={selected?.name} available={data.available} refresh={refresh} />}
            </Balance>}
        </>}
    </>;
}
