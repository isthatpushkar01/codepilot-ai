import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Icon } from '../../components/ui/Icon';
import { GlobalLoader } from '../../components/common/GlobalLoader';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function VerifyPendingPage() {
  const navigate = useNavigate();
  const {
    user,
    pendingVerificationEmail,
    resendVerificationEmail,
    checkVerificationAndActivate,
    logout,
  } = useAuth();
  const { addToast } = useToast();

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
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

  const handleCheckStatus = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setChecking(true);
    const res = await checkVerificationAndActivate();
    setChecking(false);

    if (res.verified && res.ok) {
      addToast({
        title: 'Email Verified & Activated',
        description: 'Your CodePilot AI workspace is now unlocked.',
        variant: 'success',
      });
      navigate('/overview', { replace: true });
      return;
    }

    if (res.error) {
      setErrorMsg(res.error);
    } else {
      setStatusMsg('Still waiting for verification click in your inbox.');
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setErrorMsg('');
    setStatusMsg('');
    setResending(true);
    const res = await resendVerificationEmail();
    setResending(false);

    if (res.cooldownSeconds) {
      setCooldown(res.cooldownSeconds);
    }
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not resend verification email.');
      return;
    }

    if (res.cooldownSeconds === 0) {
      addToast({ title: 'Email Already Verified', variant: 'success' });
      navigate('/overview', { replace: true });
      return;
    }

    setStatusMsg(
      `Verification email sent to ${pendingVerificationEmail || 'your inbox'}. (${res.remainingThisHour ?? 4} resend(s) remaining this hour)`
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
              We sent an activation link to{' '}
              <span className="font-mono-code font-semibold text-on-surface">
                {pendingVerificationEmail || 'your registered email'}
              </span>
              . Dashboard access stays locked until verification completes.
            </p>
          </div>
        </div>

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
          <div>1. Open your inbox (and spam folder) for the Firebase verification email.</div>
          <div>2. Click the verification link to open CodePilot AI&apos;s verification callback.</div>
          <div>3. Or click &quot;I Verified My Email&quot; below to reload your account immediately.</div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleCheckStatus}
            disabled={checking || resending}
            className="w-full h-10 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:opacity-95 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {checking ? (
              <GlobalLoader variant="inline" message="Checking Verification Status..." />
            ) : (
              <>
                <Icon name="verified" className="text-[17px]" />
                <span>I Verified My Email — Activate Account</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={cooldown > 0 || resending || checking}
            className="w-full h-10 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/60 text-xs font-semibold text-on-surface disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {resending ? (
              <GlobalLoader variant="inline" message="Sending Email..." />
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
            <span>Sign out &amp; switch account</span>
          </button>
          <Link to="/auth/login" className="font-semibold text-primary hover:underline">
            Back to Sign In
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
