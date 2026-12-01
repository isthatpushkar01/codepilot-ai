import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Icon } from '../../components/ui/Icon';
import { GlobalLoader } from '../../components/common/GlobalLoader';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

interface CheckEmailState {
  email?: string;
  message?: string;
}

export function CheckEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { requestPasswordReset } = useAuth();
  const { addToast } = useToast();

  const routeState = (location.state as CheckEmailState | null) ?? {};
  const email = routeState.email || '';

  const [statusMessage, setStatusMessage] = useState(
    routeState.message || 'Check your inbox for the Better Auth password reset link.'
  );
  const [cooldown, setCooldown] = useState<number>(0);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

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
    if (res.message) setStatusMessage(res.message);
    setCooldown(45);
    addToast({ title: 'Password reset email re-sent', variant: 'success' });
  };

  return (
    <AuthLayout>
      <div className="p-6 sm:p-8 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl space-y-5 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
          <Icon name="mark_email_read" className="text-[28px]" />
        </div>

        <div>
          <h1 className="font-geist text-2xl font-semibold text-on-surface">
            Check Your Email Inbox
          </h1>
          <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed">
            {email ? `Request dispatched for ${email}. ` : ''}
            {statusMessage}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => navigate('/auth/reset-password')}
            className="w-full h-10 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:opacity-95"
          >
            Enter Reset Token &amp; Set New Password →
          </button>

          <button
            type="button"
            disabled={cooldown > 0 || resending}
            onClick={handleResend}
            className="w-full h-9 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-mono-code text-on-surface disabled:opacity-50 flex items-center justify-center"
          >
            {resending ? (
              <GlobalLoader variant="inline" message="Sending..." />
            ) : cooldown > 0 ? (
              `Resend again in ${cooldown}s`
            ) : email ? (
              'Resend Reset Email'
            ) : (
              'Start New Recovery Request'
            )}
          </button>
        </div>

        <div className="pt-2 border-t border-outline-variant/35 text-xs">
          <Link to="/auth/login" className="text-on-surface-variant hover:text-primary font-medium">
            ← Return to Sign In
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
