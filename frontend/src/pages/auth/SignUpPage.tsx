import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Icon } from '../../components/ui/Icon';
import { GlobalLoader } from '../../components/common/GlobalLoader';
import { AnimatedInput } from '../../components/common/AnimatedInput';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function SignUpPage() {
  const navigate = useNavigate();
  const { signup, databaseStatus, recheckDatabaseHealth } = useAuth();
  const { addToast } = useToast();

  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [role, setRole] = useState('Software Engineer');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const checks = useMemo(
    () => ({
      len: password.length >= 8,
      upper: /[A-Z]/.test(password),
      digit: /[0-9]/.test(password),
      match: password.length > 0 && password === confirmPassword,
    }),
    [password, confirmPassword]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (databaseStatus.checking) {
      setErrorMsg('Still verifying Neon PostgreSQL connectivity. Please wait a moment.');
      return;
    }
    if (!databaseStatus.connected) {
      setErrorMsg(
        databaseStatus.message ||
          'Database is currently unavailable. Registration cannot proceed until Neon PostgreSQL is connected.'
      );
      return;
    }
    if (name.trim().length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (!checks.len || !checks.upper || !checks.digit) {
      setErrorMsg('Password must be 8+ characters and include an uppercase letter and digit.');
      return;
    }
    if (!checks.match) {
      setErrorMsg('Password confirmation does not match.');
      return;
    }

    setSubmitting(true);
    const res = await signup({
      name: name.trim(),
      email: email.trim(),
      password,
      organization: organization.trim() || undefined,
      role: role.trim() || 'Software Engineer',
    });
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Could not create account.');
      return;
    }

    addToast({
      title: res.emailProviderConfigured ? 'Verification Email Sent' : 'Account Pending Verification',
      description:
        res.message || `Click the activation link sent to ${email.trim()} to unlock your workspace.`,
      variant: res.emailProviderConfigured ? 'info' : 'warning',
    });
    navigate('/auth/verify-pending', {
      replace: true,
      state: {
        email: email.trim().toLowerCase(),
        emailProviderConfigured: res.emailProviderConfigured,
        message: res.message,
      },
    });
  };

  return (
    <AuthLayout maxWidthClass="max-w-lg">
      <div className="p-6 sm:p-8 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl space-y-5">
        <div>
          <h1 className="font-geist text-2xl font-semibold text-on-surface">
            Create your CodePilot AI account
          </h1>
          <p className="text-xs text-on-surface-variant mt-1">
            Initialize an isolated workspace backed by Neon PostgreSQL, Better Auth email verification, and Role-Based Access Control.
          </p>
        </div>

        {databaseStatus.checking ? (
          <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/45 text-xs text-on-surface-variant flex items-center gap-2">
            <GlobalLoader variant="inline" message="Checking Neon PostgreSQL connection..." />
          </div>
        ) : databaseStatus.connected ? (
          <div className="p-3 rounded-xl bg-tertiary/10 border border-tertiary/35 text-xs text-on-surface flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon name="verified_user" className="text-[17px] text-tertiary shrink-0" />
              <span>
                Neon PostgreSQL Connected
                {databaseStatus.postgresVersion ? ` · ${databaseStatus.postgresVersion}` : ''}
                {typeof databaseStatus.latencyMs === 'number' ? ` · ${databaseStatus.latencyMs}ms` : ''}
              </span>
            </div>
            <span className="font-mono-code text-[10px] text-tertiary font-semibold uppercase">Ready</span>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-warning/15 border border-warning/40 text-xs text-on-surface flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <Icon name="warning" className="text-[17px] text-warning shrink-0 mt-0.5" />
              <span>{databaseStatus.message}</span>
            </div>
            <button
              type="button"
              onClick={() => void recheckDatabaseHealth()}
              className="px-2.5 py-1 rounded-lg bg-surface-container border border-outline-variant/50 text-[11px] font-semibold text-on-surface hover:border-primary/50 shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-error/15 border border-error/40 text-xs text-error flex items-center gap-2">
            <Icon name="error" className="text-[17px] shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <AnimatedInput
              label="Full Name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jordan Patel"
              required
            />
            <AnimatedInput
              label="Organization / Team"
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder="northstar-eng"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <AnimatedInput
              label="Work Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jordan@company.dev"
              required
              className="font-mono-code"
            />
            <AnimatedInput
              label="Engineering Title"
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            />
          </div>

          <AnimatedInput
            label="Password"
            type={showPass ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 chars, 1 uppercase, 1 digit"
            required
            className="font-mono-code"
            rightElement={
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="text-on-surface-variant hover:text-on-surface p-1"
                aria-label="Toggle password visibility"
              >
                <Icon name={showPass ? 'visibility_off' : 'visibility'} className="text-[18px]" />
              </button>
            }
          />

          <AnimatedInput
            label="Confirm Password"
            type={showPass ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter password"
            required
            className="font-mono-code"
          />

          <div className="grid grid-cols-2 gap-1.5 p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/35 font-mono-code text-[11px]">
            {[
              { ok: checks.len, label: '8+ Characters' },
              { ok: checks.upper, label: 'Uppercase A–Z' },
              { ok: checks.digit, label: 'Number 0–9' },
              { ok: checks.match, label: 'Passwords Match' },
            ].map((c) => (
              <div
                key={c.label}
                className={`flex items-center gap-1.5 ${
                  c.ok ? 'text-tertiary font-semibold' : 'text-on-surface-variant'
                }`}
              >
                <Icon name={c.ok ? 'check_circle' : 'radio_button_unchecked'} className="text-[14px]" />
                <span>{c.label}</span>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={submitting || databaseStatus.checking || !databaseStatus.connected}
            className="w-full h-10 rounded-xl bg-primary text-on-primary font-semibold hover:opacity-95 transition-opacity disabled:opacity-60 flex items-center justify-center"
          >
            {submitting ? (
              <GlobalLoader variant="inline" message="Creating Account..." />
            ) : databaseStatus.checking ? (
              'Checking Database...'
            ) : !databaseStatus.connected ? (
              'Database Unavailable'
            ) : (
              'Create Account & Send Verification'
            )}
          </button>
        </form>

        <div className="pt-2 border-t border-outline-variant/35 flex items-center justify-between text-xs text-on-surface-variant">
          <span>Already have an account?</span>
          <Link to="/auth/login" className="font-semibold text-primary hover:underline">
            Sign In →
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
