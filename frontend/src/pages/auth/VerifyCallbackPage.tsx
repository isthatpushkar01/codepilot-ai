import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Icon } from '../../components/ui/Icon';
import { GlobalLoader } from '../../components/common/GlobalLoader';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function VerifyCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { verifyEmailToken, user } = useAuth();
  const { addToast } = useToast();

  const processedRef = useRef(false);
  const [state, setState] = useState<'verifying' | 'verified' | 'error'>('verifying');
  const [message, setMessage] = useState('Validating your verification token with Better Auth...');

  useEffect(() => {
    if (processedRef.current) return;
    processedRef.current = true;

    const run = async () => {
      if (user && user.emailVerified !== false) {
        navigate('/overview', { replace: true });
        return;
      }

      const tokenParam = searchParams.get('token') || '';
      if (!tokenParam) {
        setState('error');
        setMessage('Missing verification token in callback URL.');
        return;
      }

      const res = await verifyEmailToken(tokenParam);
      if (res.ok && res.verified) {
        setState('verified');
        setMessage(
          res.message || 'Your email address is verified and your account is now active.'
        );
        addToast({
          title: 'Email Verified & Activated',
          description: 'Sign in with your verified account to open your workspace.',
          variant: 'success',
        });
        return;
      }

      setState('error');
      setMessage(res.error || 'This verification link is invalid or has expired.');
    };

    void run();
  }, [searchParams, verifyEmailToken, navigate, addToast, user]);

  return (
    <AuthLayout maxWidthClass="max-w-md">
      <div className="p-6 sm:p-8 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl space-y-5 text-center">
        {state === 'verifying' && (
          <div className="py-6 flex flex-col items-center gap-3">
            <GlobalLoader variant="section" message="Activating Verified Account..." />
            <p className="text-xs text-on-surface-variant">{message}</p>
          </div>
        )}

        {state === 'verified' && (
          <>
            <div className="w-12 h-12 rounded-2xl bg-tertiary/15 border border-tertiary/40 mx-auto flex items-center justify-center">
              <Icon name="verified" className="text-[26px] text-tertiary" />
            </div>
            <div>
              <h1 className="font-geist text-xl font-semibold text-on-surface">
                Email Verified Successfully
              </h1>
              <p className="text-xs text-on-surface-variant mt-2">{message}</p>
            </div>
            <Link
              to="/auth/login"
              className="w-full h-10 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-95"
            >
              <span>Continue to Sign In</span>
              <Icon name="arrow_forward" className="text-[16px]" />
            </Link>
          </>
        )}

        {state === 'error' && (
          <>
            <div className="w-12 h-12 rounded-2xl bg-error/15 border border-error/40 mx-auto flex items-center justify-center">
              <Icon name="link_off" className="text-[26px] text-error" />
            </div>
            <div>
              <h1 className="font-geist text-xl font-semibold text-on-surface">
                Verification Link Issue
              </h1>
              <p className="text-xs text-error mt-2">{message}</p>
            </div>
            <div className="flex flex-col gap-2">
              <Link
                to="/auth/verify-pending"
                className="w-full h-10 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center justify-center hover:opacity-95"
              >
                Request New Verification Link
              </Link>
              <Link
                to="/auth/login"
                className="w-full h-10 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs font-semibold text-on-surface flex items-center justify-center"
              >
                Back to Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
