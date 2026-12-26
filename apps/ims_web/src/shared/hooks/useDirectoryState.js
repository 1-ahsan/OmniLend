import { useLayoutEffect, useRef, useState } from 'react';
import { directoryPath, homePath, validReference, returnPath } from '../utils/navigation.js';
import { useNavigate, useLocation } from 'react-router-dom';
import { getSession, sessionRevision, subscribeSession } from '../../features/auth/utils/authSession.js';

// Keep list controls in memory per history entry. Never cache API records or form drafts.
const entries = new Map();
const origins = new Map();
let sequence = 0;
let revision = sessionRevision();
subscribeSession(() => {
    if (revision !== sessionRevision()) {
        entries.clear();
        origins.clear();
        revision = sessionRevision();
    }
});

export function useDirectoryState(field, initial) {
    const location = useLocation();
    const key = JSON.stringify([scope(), location.pathname, location.state?.directoryKey ?? location.key]);
    const [value, setValue] = useState(() => field && Object.hasOwn(entries.get(key) ?? {}, field) ? entries.get(key)[field] : initial);
    useLayoutEffect(() => {
        if (!field) return;
        entries.set(key, { ...entries.get(key), [field]: value });
        if (entries.size > 40) entries.delete(entries.keys().next().value);
    }, [key, field, value]);
    return [value, setValue];
}

export function useRestoreScroll(ready) {
    const { key, state } = useLocation();
    const initial = useRef({ key, y: readOrigin(state?.restore)?.scrollY });
    useLayoutEffect(() => {
        if (ready && key === initial.current.key && Number.isFinite(initial.current.y)) {
            window.scrollTo(0, initial.current.y);
            initial.current.y = undefined;
        }
    }, [ready, key]);
}

function scope() {
    const user = getSession()?.user;
    return JSON.stringify([sessionRevision(), user?.id, user?.tenantId, user?.branchId]);
}

function readOrigin(key) {
    const entry = origins.get(key);
    return entry?.scope === scope() ? entry : null;
}

export function useOrigin() {
    const { pathname, search, state, key } = useLocation();
    return (selection) => {
        const token = performance.timeOrigin + ':' + ++sequence;
        origins.set(token, {
            path: pathname + search, scope: scope(), scrollY: window.scrollY,
            key: state?.directoryKey ?? key, parent: state?.origin, selection,
        });
        if (origins.size > 80) origins.delete(origins.keys().next().value);
        return token;
    };
}

export function useSelection() {
    const { state } = useLocation();
    return readOrigin(state?.origin)?.selection;
}

export function useReturnTarget(fallback) {
    const { state, pathname, search } = useLocation();
    const origin = readOrigin(state?.origin);
    const path = returnPath(origin?.path);
    return path && path !== pathname + search
        ? { to: path, state: { directoryKey: origin.key, restore: state.origin, origin: origin.parent } }
        : { to: fallback };
}

export function useSavedRecord(page) {
    const navigate = useNavigate();
    const { state } = useLocation();
    const back = useReturnTarget('..');
    return (id, editing, notice) => {
        const list = directoryPath(page);
        const details = list !== homePath() && validReference(id) ? list + '/' + id : list;
        navigate(editing ? back.to : details, {
            relative: 'path', replace: true,
            state: { ...(editing ? back.state : { origin: state?.origin }), notice },
        });
    };
}
