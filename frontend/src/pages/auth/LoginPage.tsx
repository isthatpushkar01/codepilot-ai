import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Icon } from '../../components/ui/Icon';
import { GlobalLoader } from '../../components/common/GlobalLoader';
import { AnimatedInput } from '../../components/common/AnimatedInput';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, databaseStatus, recheckDatabaseHealth } = useAuth();
  const { addToast } = useToast();

  const redirectTo = (location.state as { from?: string } | null)?.from || '/overview';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMsg('Enter your account password.');
      return;
    }
    setLoading(true);
    const res = await login(email.trim(), password);
    setLoading(false);

    if (!res.ok) {
      if (res.pendingVerification) {
        addToast({
          title: 'Email Verification Required',
          description: 'Complete email verification to unlock your CodePilot AI dashboard.',
          variant: 'warning',
        });
        navigate('/auth/verify-pending', { replace: true });
        return;
      }
      setErrorMsg(res.error || 'Authentication failed.');
      return;
    }

    addToast({
      title: 'Signed in to CodePilot AI',
      description: 'Authenticated PostgreSQL session initialized.',
      variant: 'success',
    });
    navigate(redirectTo, { replace: true });
  };

  return (
    <AuthLayout maxWidthClass="max-w-5xl">
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl">
        {/* Left Studio Showcase */}
        <div className="hidden lg:flex lg:col-span-6 p-8 bg-surface-container-low dark:bg-[#0B0D14] border-r border-outline-variant/40 flex-col justify-between gap-6">
          <div>
            <div className="text-xs font-mono-code text-secondary font-semibold">
              AST Analysis &amp; Multi-Agent Workspace
            </div>
            <h2 className="font-geist text-2xl font-semibold text-on-surface mt-3 leading-snug">
              Verify syntax trees, isolate vulnerabilities, and review diffs in one studio.
            </h2>
            <p className="text-xs text-on-surface-variant mt-2 leading-relaxed">
              Every workspace isolates uploaded repositories, AST graphs, and refactoring runs with Better Auth sessions and Neon PostgreSQL Row-Level Security.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container border border-outline-variant/50 space-y-2.5 font-mono-code text-[11px]">
            <div className="flex justify-between text-on-surface">
              <span>TS Compiler API + ESLint</span>
              <span className="text-tertiary font-semibold">Active</span>
            </div>
            <div className="flex justify-between text-on-surface">
              <span>Python stdlib ast + unittest</span>
              <span className="text-tertiary font-semibold">Active</span>
            </div>
            <div className="flex justify-between text-on-surface">
              <span>11-Agent Gemini Swarm</span>
              <span className="text-secondary font-semibold">Server-Side</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-surface-container-lowest/80 dark:bg-surface-container/60 border border-outline-variant/40 text-xs text-on-surface-variant leading-relaxed">
            <div className="font-semibold text-on-surface mb-1 flex items-center gap-1.5">
              <Icon
                name={databaseStatus.connected ? 'verified_user' : 'info'}
                className={`text-[15px] ${databaseStatus.connected ? 'text-tertiary' : 'text-warning'}`}
              />
              <span>Neon PostgreSQL &amp; Better Auth Status</span>
            </div>
            <p className="text-[11px]">{databaseStatus.message}</p>
          </div>
        </div>

        {/* Right Sign In Form */}
        <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div>
            <h1 className="font-geist text-2xl font-semibold text-on-surface">
              Sign in to CodePilot AI
            </h1>
            <p className="text-xs text-on-surface-variant mt-1">
              Enter your verified workspace email and password to access your repositories and AST studio
            </p>
          </div>

          {databaseStatus.checking ? (
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/45 text-xs text-on-surface-variant flex items-center gap-2">
              <GlobalLoader variant="inline" message="Checking Neon PostgreSQL connection..." />
            </div>
          ) : !databaseStatus.connected && (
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

          <form onSubmit={handleSignIn} className="space-y-4 text-xs">
            <AnimatedInput
              label="Email Address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.dev"
              required
              className="font-mono-code"
            />

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-mono-code text-[11px] font-medium text-on-surface-variant">
                  Password
                </span>
                <Link
                  to="/auth/forgot-password"
                  className="font-mono-code text-[11px] text-primary hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <AnimatedInput
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                className="font-mono-code"
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-on-surface-variant hover:text-on-surface p-1"
                    aria-label="Toggle password visibility"
                  >
                    <Icon name={showPassword ? 'visibility_off' : 'visibility'} className="text-[18px]" />
                  </button>
                }
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 rounded-xl bg-primary text-on-primary font-semibold hover:opacity-95 transition-opacity disabled:opacity-60 flex items-center justify-center"
            >
              {loading ? <GlobalLoader variant="inline" message="Authenticating..." /> : 'Sign In'}
            </button>
          </form>

          <div className="pt-3 border-t border-outline-variant/35 flex items-center justify-between text-xs text-on-surface-variant">
            <span>New to CodePilot AI?</span>
            <Link to="/auth/signup" className="font-semibold text-primary hover:underline">
              Create Verified Account →
            </Link>
          </div>
        </div>
      </div>
    </AuthLayout>
  );
}
