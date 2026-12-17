import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, Shield, AlertCircle } from 'lucide-react';
import { OmnilendLogo } from '../../components/common/omnilendlogo';
import { Input } from '../../components/common/input';
import { Button } from '../../components/common/button';
import { useAuth } from '../../context/AuthContext';

export const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [formData, setFormData] = useState({
    email: '',
    password: '',
    keepSignedIn: false,
  });

  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const validate = () => {
    const errs = {};
    if (!formData.email.trim()) {
      errs.email = 'Admin email address is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errs.email = 'Please enter a valid email address';
    }

    if (!formData.password) {
      errs.password = 'Password is required';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleChange = (e) => {
    const { id, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [id]: type === 'checkbox' ? checked : value,
    }));
    if (errors[id]) {
      setErrors((prev) => ({ ...prev, [id]: null }));
    }
    if (serverError) {
      setServerError('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setIsLoading(true);
    setServerError('');

    try {
      await login(formData.email, formData.password, formData.keepSignedIn);
      const redirectPath = location.state?.from?.pathname || '/dashboard';
      navigate(redirectPath, { replace: true });
    } catch (err) {
      setServerError(err.message || 'Authentication failed. Please verify your credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 flex items-center justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-md space-y-8 animate-in fade-in duration-200">
        {/* Header Branding */}
        <div className="flex flex-col items-center text-center space-y-3">
          <OmnilendLogo size="large" showSubtitle={false} />
          <div>
            <h1 className="font-space text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              SaaS Admin Portal
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Sign in to manage Omnilend organizations, billing & API entitlements.
            </p>
          </div>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-8 shadow-xl shadow-slate-200/50 space-y-6">
          {/* Server Error Alert */}
          {serverError && (
            <div className="flex items-start gap-3 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1 font-medium leading-relaxed">{serverError}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              id="email"
              type="email"
              label="Email"
              placeholder="Email"
              value={formData.email}
              onChange={handleChange}
              error={errors.email}
              startIcon={Mail}
              required
              autoComplete="email"
            />

            <div>
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                label="Password"
                placeholder="Password"
                value={formData.password}
                onChange={handleChange}
                error={errors.password}
                startIcon={Lock}
                endIcon={showPassword ? EyeOff : Eye}
                onEndIconClick={() => setShowPassword((prev) => !prev)}
                required
                autoComplete="current-password"
              />
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-slate-600 hover:text-slate-800 select-none">
                <input
                  id="keepSignedIn"
                  type="checkbox"
                  checked={formData.keepSignedIn}
                  onChange={handleChange}
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 h-4 w-4"
                />
                <span className="font-medium">Keep me signed in</span>
              </label>

              <span className="text-brand-600 hover:text-brand-700 font-semibold cursor-pointer">
                Forgot password?
              </span>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="w-full mt-2 font-semibold shadow-md shadow-brand-600/30"
              isLoading={isLoading}
            >
              Sign In
            </Button>
          </form>
        </div>

        {/* Security badge footer */}
        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400 font-medium">
          <Shield className="h-3.5 w-3.5 text-emerald-500" />
          <span>Institutional Multi-Tenant Control Plane • End-to-End Encrypted</span>
        </div>
      </div>
    </div>
  );
};
