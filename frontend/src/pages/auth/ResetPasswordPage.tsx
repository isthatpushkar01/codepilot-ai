import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Icon } from '../../components/ui/Icon';
import { AnimatedInput } from '../../components/common/AnimatedInput';
import { GlobalLoader } from '../../components/common/GlobalLoader';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { confirmPasswordReset } = useAuth();
  const { addToast } = useToast();

  const routeState = (location.state as { email?: string; token?: string } | null) ?? {};
  const initialToken = searchParams.get('token') || routeState.token || '';

  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  const checks = useMemo(() => {
    return {
      length: password.length >= 8,
      upper: /[A-Z]/.test(password),
      lower: /[a-z]/.test(password),
      number: /[0-9]/.test(password),
      symbol: /[^A-Za-z0-9]/.test(password),
    };
  }, [password]);

  const score = Object.values(checks).filter(Boolean).length;
  const matches = password.length > 0 && password === confirm;
  const entropyBits = Math.round(password.length * 4.7);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!token.trim()) {
      setErrorMsg('Enter your recovery token.');
      return;
    }
    if (!checks.length || score < 3) {
      setErrorMsg('Password must be 8+ characters with mixed case, digits, or symbols.');
      return;
    }
    if (!matches) {
      setErrorMsg('Password confirmation does not match.');
      return;
    }

    setSubmitting(true);
    const res = await confirmPasswordReset({
      token: token.trim(),
      newPassword: password,
      revokeOthers,
    });
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Password reset failed.');
      return;
    }

    setCompleted(true);
    addToast({
      title: 'Password Updated',
      description: revokeOthers ? 'All previous active sessions revoked.' : 'Credential updated.',
      variant: 'success',
    });
  };

  return (
    <AuthLayout>
      <div className="p-6 sm:p-8 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl space-y-5">
        <div className="w-11 h-11 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
          <Icon name={completed ? 'verified_user' : 'password'} className="text-[24px]" />
        </div>

        {completed ? (
          <div className="space-y-4 text-center py-3">
            <div className="w-14 h-14 mx-auto rounded-full bg-tertiary/15 text-tertiary flex items-center justify-center">
              <Icon name="check_circle" className="text-[32px]" />
            </div>
            <h1 className="font-geist text-2xl font-semibold text-on-surface">
              Password Updated
            </h1>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Your scrypt password hash has been rotated and re-anchored across your CodePilot workspace.
            </p>
            <button
              type="button"
              onClick={() => navigate('/auth/login')}
              className="w-full h-10 rounded-xl bg-primary text-on-primary text-xs font-semibold shadow-sm"
            >
              Sign In with Updated Credentials →
            </button>
          </div>
        ) : (
          <>
            <div>
              <h1 className="font-geist text-2xl font-semibold text-on-surface">
                Reset your password
              </h1>
              <p className="text-xs text-on-surface-variant mt-1">
                Paste your recovery token and configure a strong passphrase.
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-error/15 border border-error/40 text-xs text-error flex items-center gap-2">
                <Icon name="error" className="text-[17px] shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <AnimatedInput
                label="Recovery Token"
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your 40-character recovery token"
                required
                className="font-mono-code"
              />

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-mono-code text-[11px] font-medium text-on-surface-variant">
                    New Password
                  </span>
                  <span className="font-mono-code text-[11px] text-tertiary font-semibold">
                    Entropy: {entropyBits} bits
                  </span>
                </div>
                <AnimatedInput
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter strong password"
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

                <div className="grid grid-cols-4 gap-1.5 mt-2">
                  {[1, 2, 3, 4].map((bar) => (
                    <div
                      key={bar}
                      className={`h-1.5 rounded-full ${
                        score >= bar + 1
                          ? 'bg-tertiary'
                          : score >= bar
                          ? 'bg-warning'
                          : 'bg-surface-container-highest'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-3 rounded-xl bg-surface-container-low border border-outline-variant/35 font-mono-code text-[11px]">
                {[
                  { ok: checks.length, label: '8+ Characters' },
                  { ok: checks.upper, label: 'Uppercase A–Z' },
                  { ok: checks.lower, label: 'Lowercase a–z' },
                  { ok: checks.number, label: 'Digit 0–9' },
                  { ok: checks.symbol, label: 'Special Symbol' },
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

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-mono-code text-[11px] font-medium text-on-surface-variant">
                    Confirm Password
                  </span>
                  {confirm && (
                    <span
                      className={`font-mono-code text-[11px] font-semibold ${
                        matches ? 'text-tertiary' : 'text-error'
                      }`}
                    >
                      {matches ? 'Matches ✓' : 'Mismatch'}
                    </span>
                  )}
                </div>
                <AnimatedInput
                  type={showPass ? 'text' : 'password'}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Re-enter password"
                  required
                  className="font-mono-code"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-on-surface-variant">
                <input
                  type="checkbox"
                  checked={revokeOthers}
                  onChange={(e) => setRevokeOthers(e.target.checked)}
                  className="accent-primary"
                />
                <span>Revoke all other active sessions upon update</span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-xl bg-primary text-on-primary font-semibold hover:opacity-95 disabled:opacity-60 flex items-center justify-center"
              >
                {submitting ? <GlobalLoader variant="inline" message="Updating Password..." /> : 'Update Password'}
              </button>
            </form>

            <div className="pt-2 border-t border-outline-variant/35 text-xs">
              <Link to="/auth/login" className="text-on-surface-variant hover:text-primary font-medium">
                ← Return to Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
