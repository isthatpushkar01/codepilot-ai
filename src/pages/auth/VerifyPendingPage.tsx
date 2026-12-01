import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Icon } from '../../components/ui/Icon';
import { GlobalLoader } from '../../components/common/GlobalLoader';
import { useAuth } from '../../context/AuthContext';

export function VerifyPendingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    user,
    pendingVerificationEmail,
    emailProviderStatus,
    resendVerificationEmail,
    logout,
  } = useAuth();

  const stateEmail = (location.state as { email?: string; message?: string } | null)?.email;
  const activeEmail = stateEmail || pendingVerificationEmail || '';

  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [statusMsg, setStatusMsg] = useState(
    (location.state as { message?: string } | null)?.message || ''
  );
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  if (user && user.emailVerified !== false) {
    return <Navigate to="/overview" replace />;
  }

  const handleResend = async () => {
    if (cooldown > 0) return;
    setErrorMsg('');
    setStatusMsg('');
    setResending(true);
    const res = await resendVerificationEmail(activeEmail);
    setResending(false);

    if (res.cooldownSeconds) {
      setCooldown(res.cooldownSeconds);
    }
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not resend verification email.');
      return;
    }

    setStatusMsg(
      res.message ||
        `Verification email sent to ${activeEmail || 'your inbox'}. (${res.remainingThisHour ?? 4} resend(s) remaining this hour)`
    );
  };

  const handleLogout = async () => {
    await logout();
    navigate('/auth/login', { replace: true });
  };

  return (
    <AuthLayout maxWidthClass="max-w-lg">
      <div className="p-6 sm:p-8 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center shrink-0">
            <Icon name="mark_email_unread" className="text-[22px] text-primary" />
          </div>
          <div>
            <h1 className="font-geist text-xl font-semibold text-on-surface">
              Verify your email to activate CodePilot AI
            </h1>
            <p className="text-xs text-on-surface-variant mt-1">
              Dashboard access remains locked until{' '}
              <span className="font-mono-code font-semibold text-on-surface">
                {activeEmail || 'your registered email'}
              </span>{' '}
              is verified via Better Auth.
            </p>
          </div>
        </div>

        {!emailProviderStatus.configured && (
          <div className="p-3 rounded-xl bg-warning/15 border border-warning/40 text-xs text-on-surface flex items-start gap-2">
            <Icon name="warning" className="text-[17px] text-warning shrink-0 mt-0.5" />
            <span>{emailProviderStatus.message}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-error/15 border border-error/40 text-xs text-error flex items-center gap-2">
            <Icon name="error" className="text-[17px] shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {statusMsg && (
          <div className="p-3 rounded-xl bg-tertiary/15 border border-tertiary/40 text-xs text-tertiary flex items-center gap-2">
            <Icon name="check_circle" className="text-[17px] shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface-variant space-y-1.5">
          <div className="font-semibold text-on-surface">Activation checklist:</div>
          <div>1. Open your inbox (and spam folder) for the CodePilot AI verification link.</div>
          <div>2. Click the verification link to validate your Better Auth token.</div>
          <div>3. Return here and sign in with your verified email and password.</div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => navigate('/auth/login')}
            className="w-full h-10 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:opacity-95 flex items-center justify-center gap-2"
          >
            <Icon name="verified" className="text-[17px]" />
            <span>I Clicked the Verification Link — Sign In</span>
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={cooldown > 0 || resending || !emailProviderStatus.configured}
            className="w-full h-10 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/60 text-xs font-semibold text-on-surface disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {resending ? (
              <GlobalLoader variant="inline" message="Sending Verification Link..." />
            ) : cooldown > 0 ? (
              <span>Resend Available in {cooldown}s</span>
            ) : (
              <>
                <Icon name="forward_to_inbox" className="text-[17px] text-secondary" />
                <span>Resend Verification Email</span>
              </>
            )}
          </button>
        </div>

        <div className="pt-3 border-t border-outline-variant/40 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={handleLogout}
            className="text-on-surface-variant hover:text-error font-medium flex items-center gap-1"
          >
            <Icon name="logout" className="text-[15px]" />
            <span>Clear pending session</span>
          </button>
          <Link to="/auth/login" className="font-semibold text-primary hover:underline">
            Back to Sign In
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
