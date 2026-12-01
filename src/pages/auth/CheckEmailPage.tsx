import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Icon } from '../../components/ui/Icon';
import { GlobalLoader } from '../../components/common/GlobalLoader';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

interface CheckEmailState {
  email?: string;
  enclaveToken?: string;
  expiresInSeconds?: number;
  message?: string;
}

export function CheckEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { requestPasswordReset } = useAuth();
  const { addToast } = useToast();

  const routeState = (location.state as CheckEmailState | null) ?? {};
  const email = routeState.email || '';

  const [enclaveToken, setEnclaveToken] = useState(routeState.enclaveToken || '');
  const [statusMessage, setStatusMessage] = useState(
    routeState.message || 'Use your one-time recovery token below to set a new password.'
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(routeState.expiresInSeconds ?? 900);
  const [cooldown, setCooldown] = useState<number>(0);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
      setCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const expired = secondsLeft <= 0;
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const progressPct = Math.round((secondsLeft / 900) * 100);

  const handleCopyToken = async () => {
    if (!enclaveToken) return;
    try {
      await navigator.clipboard.writeText(enclaveToken);
      addToast({ title: 'Recovery token copied', variant: 'info' });
    } catch {
      addToast({ title: 'Copy failed', description: 'Copy the token manually.', variant: 'error' });
    }
  };

  const handleResend = async () => {
    if (!email) {
      navigate('/auth/forgot-password');
      return;
    }
    setResending(true);
    const res = await requestPasswordReset(email);
    setResending(false);
    if (!res.ok) {
      addToast({ title: 'Resend failed', description: res.error, variant: 'error' });
      return;
    }
    if (res.enclaveToken) setEnclaveToken(res.enclaveToken);
    if (res.message) setStatusMessage(res.message);
    setSecondsLeft(res.expiresInSeconds ?? 900);
    setCooldown(30);
    addToast({ title: 'Recovery request refreshed', variant: 'success' });
  };

  return (
    <AuthLayout>
      <div className="p-6 sm:p-8 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl space-y-5 text-center">
        <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
          <div
            className={`relative w-14 h-14 rounded-2xl flex items-center justify-center ${
              expired ? 'bg-error/15 text-error' : 'bg-primary/15 text-primary'
            }`}
          >
            <Icon name={expired ? 'timer_off' : 'mark_email_read'} className="text-[28px]" />
          </div>
        </div>

        <div>
          <h1 className="font-geist text-2xl font-semibold text-on-surface">
            {expired ? 'Recovery Window Expired' : 'Recovery Token Issued'}
          </h1>
          <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed">
            {email ? `Request recorded for ${email}. ` : ''}
            {statusMessage}
          </p>
        </div>

        {enclaveToken && !expired && (
          <div className="p-3.5 rounded-xl bg-surface-container-low border border-secondary/40 text-left space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono-code">
              <span className="text-secondary font-semibold">LOCAL WORKSPACE RECOVERY TOKEN</span>
              <button
                type="button"
                onClick={handleCopyToken}
                className="text-primary hover:underline inline-flex items-center gap-1"
              >
                <Icon name="content_copy" className="text-[13px]" />
                <span>Copy</span>
              </button>
            </div>
            <div className="font-mono-code text-xs text-on-surface break-all bg-surface-container-lowest dark:bg-surface-container px-2.5 py-2 rounded-lg border border-outline-variant/35">
              {enclaveToken}
            </div>
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/40 space-y-2 text-xs">
          <div className="flex justify-between font-mono-code">
            <span className="text-on-surface-variant">Token Validity Window</span>
            <span className="font-semibold text-on-surface tabular-nums">
              {expired ? '00:00' : `${mins}:${secs}`}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-surface-container-high overflow-hidden">
            <div
              className={`h-full rounded-full ${expired ? 'bg-error' : 'bg-primary'}`}
              style={{ width: `${expired ? 0 : progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() =>
              navigate('/auth/reset-password', {
                state: { email, token: enclaveToken },
              })
            }
            className="w-full h-10 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:opacity-95"
          >
            Enter Token &amp; Set New Password →
          </button>

          <button
            type="button"
            disabled={cooldown > 0 || resending}
            onClick={handleResend}
            className="w-full h-9 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-mono-code text-on-surface disabled:opacity-50 flex items-center justify-center"
          >
            {resending ? (
              <GlobalLoader variant="inline" message="Refreshing..." />
            ) : cooldown > 0 ? (
              `Request again in ${cooldown}s`
            ) : email ? (
              'Generate Fresh Recovery Token'
            ) : (
              'Start New Recovery Request'
            )}
          </button>
        </div>

        <div className="pt-2 border-t border-outline-variant/35 text-xs">
          <Link to="/auth/login" className="text-on-surface-variant hover:text-primary font-medium">
            ← Return to Login
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
