import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import authService from '../../../services/api/authService.js';
import PasswordInput from '../components/PasswordInput.jsx';
import PasswordRequirements from '../components/PasswordRequirements.jsx';
import { getSession, sessionRevision, subscribeSession } from '../utils/authSession.js';
import { passwordRequirements } from '../utils/passwordValidation.js';

function ChangePasswordForm() {
    const submitting = useRef(false);
    const [current, setCurrent] = useState('');
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);
    const requirements = passwordRequirements(password, confirmation);
    const valid = current.length > 0 && requirements.every(([, passed]) => passed);

    function resetFeedback() {
        setError('');
        setSuccess(false);
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting.current || !valid) return;
        submitting.current = true;
        setLoading(true);
        resetFeedback();

        try {
            await authService.changePassword(current, password);
            setCurrent('');
            setPassword('');
            setConfirmation('');
            setSuccess(true);
        } catch (error) {
            if (error.code === 'CURRENT_PASSWORD') {
                setError(error.message);
            } else if (error.status === 400) {
                setError(error.message === 'Choose a different password'
                    ? 'Choose a password different from your current password.'
                    : 'Your password does not meet the requirements.');
            } else {
                setError('Unable to change your password. Please try again.');
            }
        } finally {
            submitting.current = false;
            setLoading(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} onChange={resetFeedback} className="space-y-5">
            <PasswordInput
                id="current-password"
                label="Current password"
                autoComplete="current-password"
                value={current}
                onChange={setCurrent}
                disabled={loading}
            />
            <PasswordInput
                id="new-password"
                label="New password"
                value={password}
                onChange={setPassword}
                disabled={loading}
            />
            <PasswordInput
                id="confirm-password"
                label="Confirm new password"
                value={confirmation}
                onChange={setConfirmation}
                disabled={loading}
            />
            <PasswordRequirements requirements={requirements} />
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {success && <p role="status" className="text-sm text-green-700">Password changed successfully.</p>}
            <button
                type="submit"
                disabled={!valid || loading}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
                {loading ? 'Changing password...' : 'Change Password'}
            </button>
        </form>
    );
}

const currency = new Intl.NumberFormat('en-PK', {
    style: 'currency', currency: 'PKR', currencyDisplay: 'code',
    minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const joiningDate = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function ProfileSection({ title, fields }) {
    return (
        <section className="border-b border-gray-200 p-4 last:border-0 sm:p-6">
            <h2 className="mb-3 text-lg font-semibold text-gray-800">{title}</h2>
            <dl className="space-y-3 text-sm">
                {fields.map(([label, value]) => (
                    <div key={label} className="grid gap-1 sm:grid-cols-[8rem_minmax(0,1fr)]">
                        <dt className="text-gray-500">{label}</dt>
                        <dd className="wrap-anywhere text-gray-900">{value || 'Not provided'}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

function ProfileDetails() {
    const [profile, setProfile] = useState(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        authService.getProfile().then(data => {
            if (active) setProfile(data);
        }).catch(() => {
            if (active) setFailed(true);
        });
        return () => { active = false; };
    }, [attempt]);

    if (failed) {
        return (
            <div className="p-5 text-sm">
                <p role="alert" className="text-red-600">Unable to load your profile.</p>
                <button
                    type="button"
                    className="mt-3 rounded-md border border-gray-300 px-4 py-2 hover:bg-gray-50"
                    onClick={() => {
                        setFailed(false);
                        setAttempt(value => value + 1);
                    }}
                >
                    Retry
                </button>
            </div>
        );
    }

    if (!profile) return <p role="status" className="p-5 text-sm text-gray-600">Loading profile…</p>;

    const { fullName, email, phone, cnic, designation, branch, salary, bonus } = profile;
    return (
        <>
            <ProfileSection title="Personal information" fields={[
                ['Full name', fullName],
                ['Email', email],
                ['Phone', phone],
                ['CNIC', cnic?.replace(/^(\d{5})(\d{7})(\d)$/, '$1-$2-$3')],
            ]} />
            <ProfileSection title="Employment information" fields={[
                ['Designation', designation],
                ['Joining date', profile.joiningDate && joiningDate.format(new Date(profile.joiningDate))],
                ['Branch', branch ? [branch.name, branch.code].filter(Boolean).join(' · ') : 'Unassigned'],
            ]} />
            <ProfileSection title="Compensation" fields={[
                ['Salary', salary != null && currency.format(salary)],
                ['Bonus', bonus != null && currency.format(bonus)],
            ]} />
        </>
    );
}

export default function ProfilePage() {
    const revision = useSyncExternalStore(subscribeSession, sessionRevision);
    const session = getSession();
    if (!session || session.restricted) return null;

    return (
        <AppLayout title="Profile">
            <div className="@container mx-auto max-w-7xl">
                <div className="grid items-start gap-5 @3xl:grid-cols-2">
                    <div className="min-w-0 rounded-lg border border-gray-200 bg-white">
                        <ProfileDetails key={revision} />
                    </div>
                    <section className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
                        <h2 className="mb-4 text-lg font-semibold text-gray-800">Account security</h2>
                        <ChangePasswordForm />
                    </section>
                </div>
            </div>
        </AppLayout>
    );
}
