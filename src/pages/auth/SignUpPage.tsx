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
  const { signup, loginWithGoogle, loginWithDemoAccount } = useAuth();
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

    if (res.pendingVerification) {
      addToast({
        title: 'Verification Email Sent',
        description: `Click the activation link sent to ${email.trim()} to unlock your workspace.`,
        variant: 'info',
      });
      navigate('/auth/verify-pending', { replace: true });
      return;
    }

    addToast({
      title: 'Workspace Created',
      description: `Welcome to CodePilot AI, ${name.trim()}.`,
      variant: 'success',
    });
    navigate('/overview');
  };

  const handleGoogleSignUp = async () => {
    setErrorMsg('');
    setSubmitting(true);
    const res = await loginWithGoogle();
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Google Sign-In failed.');
      return;
    }
    addToast({
      title: 'Workspace Initialized with Google',
      description: 'Firebase & Firestore workspace synced.',
      variant: 'success',
    });
    navigate('/overview');
  };

  const handleDemoAccess = async () => {
    setErrorMsg('');
    setSubmitting(true);
    const res = await loginWithDemoAccount();
    setSubmitting(false);
    if (res.ok) {
      addToast({ title: 'Signed in to Workspace Sandbox', variant: 'success' });
      navigate('/overview');
    } else {
      setErrorMsg(res.error || 'Demo sign in failed.');
    }
  };

  return (
    <AuthLayout maxWidthClass="max-w-lg">
      <div className="p-6 sm:p-8 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl space-y-5">
        <div>
          <h1 className="font-geist text-2xl font-semibold text-on-surface">
            Create your CodePilot AI account
          </h1>
          <p className="text-xs text-on-surface-variant mt-1">
            Initialize an isolated workspace for AST inspection, multi-agent refactoring, and security triage.
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-error/15 border border-error/40 text-xs text-error flex items-center gap-2">
            <Icon name="error" className="text-[17px] shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignUp}
          disabled={submitting}
          className="w-full h-10 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/60 text-xs font-semibold text-on-surface flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          <Icon name="verified_user" className="text-[16px] text-secondary" />
          <span>Continue with Google</span>
        </button>

        <div className="relative flex items-center">
          <div className="flex-1 border-t border-outline-variant/40" />
          <span className="px-3 text-[11px] font-mono-code text-on-surface-variant">or register with email</span>
          <div className="flex-1 border-t border-outline-variant/40" />
        </div>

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
              label="Role"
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
            disabled={submitting}
            className="w-full h-10 rounded-xl bg-primary text-on-primary font-semibold hover:opacity-95 transition-opacity disabled:opacity-60 flex items-center justify-center"
          >
            {submitting ? (
              <GlobalLoader variant="inline" message="Provisioning Workspace..." />
            ) : (
              'Create Account'
            )}
          </button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-1 border-t border-outline-variant/40" />
          <span className="px-3 text-[11px] font-mono-code text-on-surface-variant">or</span>
          <div className="flex-1 border-t border-outline-variant/40" />
        </div>

        <button
          type="button"
          onClick={handleDemoAccess}
          disabled={submitting}
          className="w-full h-10 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/50 text-xs font-semibold text-on-surface flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <Icon name="rocket_launch" className="text-[16px] text-secondary" />
          <span>Try Sample Workspace (developer@codepilot.dev)</span>
        </button>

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
