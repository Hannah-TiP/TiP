'use client';

import { Suspense, useState } from 'react';
import { signIn, getSession } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { buildAuthRedirectUrl, isSafeRedirectPath } from '@/lib/redirect-validation';
import GoogleSignInButton from '@/components/GoogleSignInButton';
import SocialSignInButtons from '@/components/SocialSignInButtons';
import { startGoogleRedirect } from '@/lib/google-oauth';
import {
  APPLE_SERVICES_ID,
  isSocialProviderVisible,
  startSocialRedirect,
} from '@/lib/social-oauth';
import type { SocialProvider } from '@/lib/social-oauth';
import { useInAppBrowser } from '@/lib/in-app-browser';
import PasswordInput from '@/components/PasswordInput';
import WebviewLoginNotice from '@/components/auth/WebviewLoginNotice';
import { useLanguage } from '@/contexts/LanguageContext';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
const KAKAO_REST_API_KEY = process.env.NEXT_PUBLIC_KAKAO_REST_API_KEY || '';
const NAVER_CLIENT_ID = process.env.NEXT_PUBLIC_NAVER_CLIENT_ID || '';
const DEFAULT_REDIRECT = '/my-page';

function SignInForm() {
  const { t } = useLanguage();
  const webview = useInAppBrowser();
  const searchParams = useSearchParams();
  // Pre-fill the email when arriving from the signup screen's "account
  // already exists" panel (it links here with ?email=).
  const [email, setEmail] = useState(searchParams.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Accept both `callbackUrl` (NextAuth convention used by callers like the
  // hotel-page Reserve flow and the Flywire checkout page) and the legacy
  // `redirect` param. Either drops the user back where they came from after
  // a successful sign-in. Both are guarded by `isSafeRedirectPath` so a
  // crafted query like `?callbackUrl=https://evil.com` or `?callbackUrl=//evil.com`
  // can't bounce the user off-site after auth.
  const rawCallback = searchParams.get('callbackUrl');
  const rawRedirect = searchParams.get('redirect');
  const safeRedirect =
    (rawCallback && isSafeRedirectPath(rawCallback) ? rawCallback : null) ||
    (rawRedirect && isSafeRedirectPath(rawRedirect) ? rawRedirect : null) ||
    '';
  const redirectTo = safeRedirect || DEFAULT_REDIRECT;

  // Forward a referral code through to /register if the user clicks "Sign up"
  // from this page. The actual claim happens at register-time on the backend.
  const rawRef = searchParams.get('ref') ?? '';
  const referralCode = /^[A-Z0-9]{4,16}$/i.test(rawRef) ? rawRef.toUpperCase() : '';

  // Full-page top-level redirect to Google (SMA-133). The /auth/google/callback
  // page completes the exchange + session and routes back to `safeRedirect`
  // (threading the onboarding hop + referral). Same-tab redirect avoids the
  // iOS-Safari popup-postMessage failure.
  const handleGoogleClick = () => {
    setError('');
    setIsLoading(true);
    startGoogleRedirect({
      clientId: GOOGLE_CLIENT_ID,
      returnTo: safeRedirect,
      ref: referralCode || null,
      from: 'sign-in',
    });
  };

  // Kakao / Naver mirror the Google full-page redirect (SMA-114). The
  // /auth/{provider}/callback page completes the exchange + session.
  const handleSocialClick = (provider: SocialProvider) => {
    setError('');
    setIsLoading(true);
    startSocialRedirect({
      provider,
      clientId:
        provider === 'apple'
          ? APPLE_SERVICES_ID
          : provider === 'kakao'
            ? KAKAO_REST_API_KEY
            : NAVER_CLIENT_ID,
      returnTo: safeRedirect,
      ref: referralCode || null,
      from: 'sign-in',
    });
  };

  const showKakao = isSocialProviderVisible('kakao') && !!KAKAO_REST_API_KEY && !webview.inApp;
  const showNaver = isSocialProviderVisible('naver') && !!NAVER_CLIENT_ID && !webview.inApp;
  const showApple = isSocialProviderVisible('apple') && !webview.inApp;
  const showAnySocial =
    (!!GOOGLE_CLIENT_ID && !webview.inApp) || showKakao || showNaver || showApple;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
      });
      if (result?.error) {
        setError(t('auth.error_invalid_credentials'));
      } else {
        const session = await getSession();
        const needsOnboarding = session?.user && !session.user.onboarding_completed;
        window.location.href = needsOnboarding
          ? buildAuthRedirectUrl('/onboarding', { ref: referralCode, redirect: safeRedirect })
          : redirectTo;
      }
    } catch {
      setError(t('auth.error_login_failed'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="mt-8 w-full max-w-[420px] overflow-hidden rounded-xl bg-white shadow-lg">
      <div className="flex flex-col gap-6 p-6 md:p-8">
        <h2 className="text-center text-[20px] font-semibold text-green-dark">
          {t('auth.welcome_back')}
        </h2>

        {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>}

        {showAnySocial && (
          <>
            <div className="flex flex-col gap-3">
              {GOOGLE_CLIENT_ID && !webview.inApp && (
                <GoogleSignInButton onClick={handleGoogleClick} disabled={isLoading} />
              )}
              {(showApple || showKakao || showNaver) && (
                <SocialSignInButtons
                  onProviderClick={handleSocialClick}
                  providers={[
                    ...(showApple ? (['apple'] as const) : []),
                    ...(showKakao ? (['kakao'] as const) : []),
                    ...(showNaver ? (['naver'] as const) : []),
                  ]}
                  disabled={isLoading}
                />
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-gray-200" />
              <span className="text-xs text-gray-text">{t('auth.or')}</span>
              <div className="h-px flex-1 bg-gray-200" />
            </div>
          </>
        )}

        {webview.inApp && <WebviewLoginNotice info={webview} />}

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('auth.email_placeholder')}
            required
            disabled={isLoading}
            className="w-full rounded-lg border border-gray-200 px-4 py-3 outline-none focus:border-green-dark"
          />

          <PasswordInput
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('auth.password_placeholder')}
            required
            disabled={isLoading}
            className="w-full rounded-lg border border-gray-200 px-4 py-3 outline-none focus:border-green-dark"
          />

          <Link href="/forgot-password" className="text-sm text-green-dark hover:underline">
            {t('auth.forgot_password')}
          </Link>

          <button
            type="submit"
            disabled={isLoading}
            className="flex h-12 w-full items-center justify-center rounded-lg bg-green-dark text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isLoading ? t('auth.signing_in') : t('auth.continue')}
          </button>
        </form>
      </div>

      <div className="border-t border-gray-100 bg-gray-50 px-6 py-4 text-center text-sm md:px-8">
        <span className="text-gray-text">{t('auth.no_account')}</span>
        <Link
          href={buildAuthRedirectUrl('/register', {
            ref: referralCode,
            redirect: rawRedirect ?? undefined,
          })}
          className="font-medium text-green-dark hover:underline"
        >
          {t('auth.sign_up')}
        </Link>
      </div>
    </div>
  );
}

export default function SignInPage() {
  const { t } = useLanguage();
  return (
    <main className="flex min-h-screen flex-col bg-gray-light">
      {/* Top Bar */}
      <div className="flex h-14 items-center justify-between border-b border-gray-border bg-white px-4 md:px-10">
        <Link href="/">
          <Image
            src="/bible_TIP_profil_400x400px.svg"
            alt={t('auth.logo_alt')}
            className="h-9"
            width={36}
            height={36}
          />
        </Link>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 md:px-10">
        <div className="text-center">
          <h1 className="font-primary text-[32px] italic text-green-dark md:text-[48px]">
            {t('auth.sign_in_headline')}
          </h1>
          <p className="mt-2 text-gray-text">{t('auth.sign_in_subtitle')}</p>
        </div>

        <Suspense
          fallback={
            <div className="mt-8 h-64 w-full max-w-[420px] animate-pulse rounded-xl bg-white" />
          }
        >
          <SignInForm />
        </Suspense>
      </div>
    </main>
  );
}
