import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Icon } from '../../components/ui/Icon';
import { AnimatedInput } from '../../components/common/AnimatedInput';
import { GlobalLoader } from '../../components/common/GlobalLoader';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const { requestPasswordReset, emailProviderStatus } = useAuth();
  const { addToast } = useToast();

  const [email, setEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Enter a valid work email address.');
      return;
    }

    setSubmitting(true);
    const res = await requestPasswordReset(email.trim());
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Unable to process recovery request.');
      return;
    }

    addToast({
      title: 'Recovery Email Sent',
      description: res.message || `Check ${email.trim()} for your reset link.`,
      variant: 'success',
    });

    navigate('/auth/check-email', {
      state: {
        email: email.trim().toLowerCase(),
        message: res.message,
      },
    });
  };

  return (
    <AuthLayout>
      <div className="p-6 sm:p-8 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl space-y-5">
        <div className="w-11 h-11 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
          <Icon name="lock_reset" className="text-[24px]" />
        </div>

        <div>
          <h1 className="font-geist text-2xl font-semibold text-on-surface">
            Forgot your password?
          </h1>
          <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
            Enter your verified account email to receive a time-limited Better Auth password reset link.
          </p>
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

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <AnimatedInput
            label="Account Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.dev"
            required
            className="font-mono-code"
          />

          <button
            type="submit"
            disabled={submitting || !emailProviderStatus.configured}
            className="w-full h-10 rounded-xl bg-primary text-on-primary font-semibold hover:opacity-95 disabled:opacity-60 flex items-center justify-center"
          >
            {submitting ? (
              <GlobalLoader variant="inline" message="Sending Reset Link..." />
            ) : (
              'Send Password Reset Link'
            )}
          </button>
        </form>

        <div className="pt-2 border-t border-outline-variant/35 flex items-center justify-between text-xs">
          <Link to="/auth/login" className="text-on-surface-variant hover:text-primary font-medium">
            ← Return to Sign In
          </Link>
          <Link to="/auth/reset-password" className="font-mono-code text-secondary hover:underline">
            Have a token?
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
