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
  const { completeEmailVerificationCode, checkVerificationAndActivate, user } = useAuth();
  const { addToast } = useToast();

  const processedRef = useRef(false);
  const [state, setState] = useState<'verifying' | 'verified_needs_login' | 'error'>('verifying');
  const [message, setMessage] = useState('Validating your email verification link...');

  useEffect(() => {
    if (processedRef.current) return;
    processedRef.current = true;

    const run = async () => {
      if (user && user.emailVerified !== false) {
        navigate('/overview', { replace: true });
        return;
      }

      const oobCode = searchParams.get('oobCode');
      const mode = searchParams.get('mode');

      if (oobCode && (!mode || mode === 'verifyEmail')) {
        const res = await completeEmailVerificationCode(oobCode);
        if (res.ok && res.activated) {
          addToast({
            title: 'Account Verified',
            description: 'Welcome to CodePilot AI.',
            variant: 'success',
          });
          navigate('/overview', { replace: true });
          return;
        }
        if (res.ok) {
          setState('verified_needs_login');
          setMessage('Your email address has been verified! Sign in with your credentials to enter your workspace.');
          return;
        }
        setState('error');
        setMessage(res.error || 'The verification link is invalid or expired.');
        return;
      }

      // Firebase hosted handler redirected back without oobCode
      const check = await checkVerificationAndActivate();
      if (check.verified && check.ok) {
        addToast({
          title: 'Account Activated',
          description: 'Email verification confirmed.',
          variant: 'success',
        });
        navigate('/overview', { replace: true });
        return;
      }

      setState('verified_needs_login');
      setMessage(
        'If you clicked the verification link from your email, sign in to activate your verified session.'
      );
    };

    void run();
  }, [searchParams, completeEmailVerificationCode, checkVerificationAndActivate, navigate, addToast, user]);

  return (
    <AuthLayout maxWidthClass="max-w-md">
      <div className="p-6 sm:p-8 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest dark:bg-surface-container-low shadow-2xl space-y-5 text-center">
        {state === 'verifying' && (
          <div className="py-6 flex flex-col items-center gap-3">
            <GlobalLoader variant="section" message="Activating Verified Account..." />
            <p className="text-xs text-on-surface-variant">{message}</p>
          </div>
        )}

        {state === 'verified_needs_login' && (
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
