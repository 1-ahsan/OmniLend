
import { useState } from 'react';
import { Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { ENV } from '../../../config/env';
import authService from '../../../services/api/authService.js';
import { useNavigate } from 'react-router-dom';


export default function LoginPage() {

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const navigate = useNavigate();

    const handleLogin = async (e) => {
    e.preventDefault();

    setError('');
    setLoading(true);

    try {
        const result = await authService.login(email, password);

        const user = result.user;

        if (user.accountType === 'tenant_manager') {
            navigate('/manager', { replace: true });
        } 
        else if (user.accountType === 'tenant_user') {
            navigate('/data-operator', { replace: true });
        } 
        else {
            sessionStorage.removeItem('accessToken');
            sessionStorage.removeItem('user');

            setError(
                'This application does not support your account type.'
            );
        }

    } catch (error) {
        setError(error.message);
    } finally {
        setLoading(false);
    }
};

    return (
        <div className="min-h-screen bg-slate-50 flex">

            {/* Left Section */}
            <div className="hidden lg:flex lg:w-1/2 bg-slate-950 text-white p-16 flex-col justify-between">

                <div>
                    <h1 className="text-3xl font-bold tracking-tight">
                        Omni<span className="text-blue-500">Lend</span>
                    </h1>

                    <p className="text-slate-400 mt-2 text-sm">
                        Installment Management System
                    </p>
                </div>

                <div className="max-w-lg">
                    <div className="w-14 h-14 rounded-2xl bg-blue-500/10 flex items-center justify-center mb-8">
                        <LockKeyhole size={28} className="text-blue-400" />
                    </div>

                    <h2 className="text-4xl font-semibold leading-tight">
                        Manage your business with confidence.
                    </h2>

                    <p className="text-slate-400 mt-6 leading-7">
                        A centralized platform to manage customers,
                        products, installment plans and business
                        operations across your organization.
                    </p>
                </div>

                <p className="text-sm text-slate-500">
                    © {new Date().getFullYear()} {ENV.APP_NAME}. All rights reserved.
                </p>

            </div>

            {/* Right Section */}
            <div className="flex-1 flex items-center justify-center p-6 sm:p-10">

                <div className="w-full max-w-md">

                    <div className="lg:hidden mb-12">
                        <h1 className="text-3xl font-bold text-slate-900">
                            Omni<span className="text-blue-600">Lend</span>
                        </h1>
                    </div>

                    <div className="mb-8">
                        <h2 className="text-3xl font-bold text-slate-900">
                            Welcome back
                        </h2>

                        <p className="text-slate-500 mt-2">
                            Sign in to access your employee account.
                        </p>
                    </div>

                    <form onSubmit={handleLogin} className="space-y-6">

                        {/* Email */}
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-2">
                                Email address
                            </label>

                            <div className="relative">
                                <Mail
                                    size={19}
                                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="Enter your email"
                                    required
                                    className="w-full h-12 pl-12 pr-4 rounded-lg border border-slate-200 bg-white outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10"
                                />
                            </div>
                        </div>

                        {/* Password */}
                        <div>
                            <div className="flex justify-between mb-2">
                                <label className="text-sm font-medium text-slate-700">
                                    Password
                                </label>

                                <button
                                    type="button"
                                    className="text-sm font-medium text-blue-600 hover:text-blue-700"
                                >
                                    Forgot password?
                                </button>
                            </div>

                            <div className="relative">
                                <LockKeyhole
                                    size={19}
                                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                                />

                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="Enter your password"
                                    required
                                    className="w-full h-12 pl-12 pr-12 rounded-lg border border-slate-200 bg-white outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10"
                                />

                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                >
                                    {showPassword
                                        ? <EyeOff size={19} />
                                        : <Eye size={19} />
                                    }
                                </button>
                            </div>
                        </div>

                        {/* Error */}
                        {error && (
                            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-600">
                                {error === 'INVALID_CREDENTIALS'
                                    ? 'Invalid email or password.'
                                    : error}
                            </div>
                        )}

                        {/* Remember Me */}
                        <div className="flex items-center gap-2">
                            <input
                                type="checkbox"
                                id="remember"
                                className="w-4 h-4 accent-blue-600"
                            />

                            <label
                                htmlFor="remember"
                                className="text-sm text-slate-600"
                            >
                                Remember me
                            </label>
                        </div>

                        {/* Login Button */}
                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full h-12 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 transition shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {loading ? 'Signing in...' : 'Sign in'}
                        </button>

                    </form>

                    <p className="text-center text-sm text-slate-400 mt-10">
                        Secure employee access · OmniLend
                    </p>

                </div>

            </div>

        </div>
    );
}
