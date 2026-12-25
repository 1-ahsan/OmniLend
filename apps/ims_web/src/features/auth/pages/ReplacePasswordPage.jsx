import { useRef, useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import PasswordInput from '../components/PasswordInput.jsx';
import PasswordRequirements from '../components/PasswordRequirements.jsx';
import { passwordRequirements } from '../utils/passwordValidation.js';
import authService from '../../../services/api/authService.js';
import { clearSession } from '../utils/authSession.js';

export default function ReplacePasswordPage() {
    const submitting = useRef(false);
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const requirements = passwordRequirements(password, confirmation);
    const valid = requirements.every(([, passed]) => passed);

    function clearInputs() {
        setPassword('');
        setConfirmation('');
    }

    function returnToLogin() {
        clearInputs();
        clearSession();
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting.current || !valid) return;

        submitting.current = true;
        setLoading(true);
        setError('');

        try {
            await authService.replacePassword(password);
            clearInputs();
        } catch (error) {
            if (error.status === 400) {
                setError(error.message === 'Choose a different password'
                    ? 'Choose a password different from your existing password.'
                    : 'Your password does not meet the requirements.');
            } else if (error.message === 'Unable to connect to the server. Please try again.') {
                setError(error.message);
            } else {
                setError('Unable to change your password. Please try again.');
            }
        } finally {
            submitting.current = false;
            setLoading(false);
        }
    }

    return (
        <main className="min-h-screen bg-slate-50 flex items-center justify-center px-5 py-10">
            <div className="w-full max-w-md">
                <div className="text-center mb-8">
                    <h1 className="text-3xl font-bold tracking-tight text-slate-950">
                        Omni<span className="text-blue-600">Lend</span>
                    </h1>
                    <p className="text-sm text-slate-500 mt-2">Installment Management System</p>
                </div>
                <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
                    <LockKeyhole className="text-blue-600 mb-4" size={26} />
                    <h2 className="text-2xl font-semibold text-slate-900">Change your password</h2>
                    <p className="mt-2 text-sm text-slate-600">
                        You signed in with a temporary password.
                        Create a new password to continue to your account.
                    </p>
                    <form onSubmit={handleSubmit} className="mt-6 space-y-5">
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
                        <button
                            type="submit"
                            disabled={!valid || loading}
                            className="w-full rounded-lg bg-blue-600 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {loading ? 'Changing password...' : 'Change Password & Continue'}
                        </button>
                        <button
                            type="button"
                            disabled={loading}
                            onClick={returnToLogin}
                            className="w-full text-sm font-medium text-blue-600 hover:underline disabled:opacity-50"
                        >
                            Back to Login
                        </button>
                    </form>
                </section>
            </div>
        </main>
    );
}
