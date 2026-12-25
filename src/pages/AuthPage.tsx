import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
  X,
} from 'lucide-react';
import {
  apiCheckUsername,
  apiCompleteRecoveryLink,
  apiGetKontyraAuthUrl,
  apiGetKontyraStatus,
  apiValidateRecoveryLink,
  ServerUser,
} from '../services/cardRepository';
import { PasswordChecklist } from '../components/PasswordChecklist';
import {
  checkUsernameFormat,
  evaluatePasswordChecks,
  formatUserFacingAuthError,
} from '../utils/authValidation';

interface AuthPageProps {
  mode: 'signin' | 'signup' | 'recover';
  recoveryToken?: string;
  onSwitchMode: (mode: 'signin' | 'signup') => void;
  onNavigateHome: () => void;
  onOpenSupport?: () => void;
  onAuthComplete: () => void;
  onGoogleSignIn: (acceptedLegalDocuments?: boolean) => Promise<void>;
  onEmailFirebaseFallbackSignIn: (email: string, password: string) => Promise<void>;
  onServerAuthSuccess: (token: string, user: ServerUser) => void;
  onSignUpWithServer: (payload: {
    username: string;
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    acceptedLegalDocuments: boolean;
  }) => Promise<{ token: string; user: ServerUser }>;
  onSignInWithServer: (payload: {
    mode: 'username' | 'email';
    identifier: string;
    password: string;
  }) => Promise<{ token: string; user: ServerUser }>;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  mode,
  recoveryToken,
  onSwitchMode,
  onNavigateHome,
  onOpenSupport,
  onAuthComplete,
  onGoogleSignIn,
  onEmailFirebaseFallbackSignIn,
  onServerAuthSuccess,
  onSignUpWithServer,
  onSignInWithServer,
}) => {
  const [signInMethod, setSignInMethod] = useState<'username' | 'email'>('username');

  // Sign In fields
  const [identifier, setIdentifier] = useState('');
  const [signInPassword, setSignInPassword] = useState('');

  // Sign Up fields: username, full name, email, password twice
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedLegalDocuments, setAcceptedLegalDocuments] = useState(false);
  const [consentAttempted, setConsentAttempted] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleConnecting, setGoogleConnecting] = useState(false);
  const [kontyraConnecting, setKontyraConnecting] = useState(false);
  const [pendingKontyraUrl, setPendingKontyraUrl] = useState<string | null>(null);
  const [pendingSsoProvider, setPendingSsoProvider] = useState<
    'google' | 'kontyra' | null
  >(null);
  const [ssoFeedback, setSsoFeedback] = useState<{
    tone: 'error' | 'notice';
    message: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showForgotHelp, setShowForgotHelp] = useState(false);

  // Recovery link state
  const [recoveryState, setRecoveryState] = useState<{
    status: 'loading' | 'valid' | 'invalid';
    username?: string;
    fullName?: string;
    expiresAtMs?: number;
    error?: string;
  }>({ status: 'loading' });
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState('');

  const [usernameStatus, setUsernameStatus] = useState<{
    state: 'idle' | 'checking' | 'available' | 'taken' | 'invalid';
    message: string;
  }>({ state: 'idle', message: '' });

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const consentCardRef = useRef<HTMLDivElement | null>(null);
  const consentCheckboxRef = useRef<HTMLInputElement | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    setError(null);
    setSsoFeedback(null);
    setPendingKontyraUrl(null);
    setPendingSsoProvider(null);
    setAcceptedLegalDocuments(false);
    setConsentAttempted(false);
    setShowForgotHelp(false);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'recover') return;
    const token = (recoveryToken || '').trim();
    if (!token) {
      setRecoveryState({
        status: 'invalid',
        error: 'This recovery link is missing a token. Ask support for a fresh recovery link.',
      });
      return;
    }
    let cancelled = false;
    setRecoveryState({ status: 'loading' });
    setRecoveryPassword('');
    setRecoveryConfirmPassword('');
    void apiValidateRecoveryLink(token)
      .then((res) => {
        if (cancelled) return;
        setRecoveryState({
          status: 'valid',
          username: res.username,
          fullName: res.fullName,
          expiresAtMs: res.expiresAtMs,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setRecoveryState({
          status: 'invalid',
          error: formatUserFacingAuthError(
            err,
            'This recovery link is invalid or has expired. Ask support for a fresh recovery link.'
          ).message,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [mode, recoveryToken]);

  useEffect(() => {
    if (!pendingSsoProvider) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPendingSsoProvider(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingSsoProvider]);

  // Debounced live username verification during Sign Up
  useEffect(() => {
    if (mode !== 'signup') return;
    const trimmed = username.trim().replace(/^@/, '');
    if (!trimmed) {
      setUsernameStatus({ state: 'idle', message: '' });
      return;
    }

    const localCheck = checkUsernameFormat(trimmed);
    if (!localCheck.valid) {
      setUsernameStatus({ state: 'invalid', message: localCheck.message });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ state: 'checking', message: 'Checking availability...' });
    const timer = window.setTimeout(() => {
      void apiCheckUsername(localCheck.normalized)
        .then((res) => {
          if (cancelled) return;
          if (!res.valid) {
            setUsernameStatus({ state: 'invalid', message: res.message });
          } else if (!res.available) {
            setUsernameStatus({ state: 'taken', message: res.message });
          } else {
            setUsernameStatus({ state: 'available', message: res.message });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setUsernameStatus({ state: 'idle', message: '' });
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, username]);

  const finishKontyraStatusCheck = async () => {
    try {
      const status = await apiGetKontyraStatus();
      if (status.connected && status.token && status.user) {
        onServerAuthSuccess(status.token, status.user);
        onAuthComplete();
      } else {
        setSsoFeedback({
          tone: 'notice',
          message: 'Kontyra sign-in did not complete. Check popup cookies or try again.',
        });
      }
    } catch (err) {
      setSsoFeedback({
        tone: 'error',
        message: formatUserFacingAuthError(err, 'Unable to verify Kontyra session.').message,
      });
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as { type?: string; error?: string } | null;
      if (data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setKontyraConnecting(false);
        setPendingKontyraUrl(null);
        setSsoFeedback(null);
        setError(null);
        void finishKontyraStatusCheck();
      } else if (data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setKontyraConnecting(false);
        const formatted = formatUserFacingAuthError(
          data.error,
          'Kontyra sign-in could not be completed. Please try again.'
        );
        setSsoFeedback({
          tone: formatted.isCancellation ? 'notice' : 'error',
          message: formatted.message,
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  });

  useEffect(() => {
    if (!pendingKontyraUrl) return;
    const handleWindowFocus = () => {
      void (async () => {
        try {
          const status = await apiGetKontyraStatus();
          if (status.connected && status.token && status.user) {
            setPendingKontyraUrl(null);
            onServerAuthSuccess(status.token, status.user);
            onAuthComplete();
          }
        } catch {
          // Ignore until callback finishes
        }
      })();
    };
    window.addEventListener('focus', handleWindowFocus);
    return () => window.removeEventListener('focus', handleWindowFocus);
  }, [pendingKontyraUrl, onServerAuthSuccess, onAuthComplete]);

  const requireLegalAcceptance = () => {
    if (mode !== 'signup' || acceptedLegalDocuments) return true;
    setConsentAttempted(true);
    setError('Please agree to the Terms of Service and Privacy Policy to create an account.');
    consentCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => consentCheckboxRef.current?.focus(), 120);
    return false;
  };

  const startKontyraFlow = async (acceptedLegal: boolean) => {
    setError(null);
    setSsoFeedback(null);
    setPendingKontyraUrl(null);
    setKontyraConnecting(true);

    // Open blank popup synchronously during click gesture so mobile/iframe browsers don't block it
    const popup = window.open('', 'kontyra_oauth_popup', 'width=600,height=720');
    if (popup && !popup.closed) {
      try {
        popup.document.write(
          '<!doctype html><html><body style="font-family:system-ui,sans-serif;background:#09090B;color:#FAFAFA;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;"><p style="font-size:14px;color:#A1A1AA;">Connecting to Kontyra…</p></body></html>'
        );
      } catch {
        // Cross-origin guard if browser restricted document write
      }
    }

    try {
      const authUrl = await apiGetKontyraAuthUrl(acceptedLegal);
      if (!popup || popup.closed) {
        setKontyraConnecting(false);
        setPendingKontyraUrl(authUrl);
        setSsoFeedback({
          tone: 'error',
          message: 'Your browser blocked the automatic popup. Tap "Open Kontyra Sign-In" below to continue.',
        });
        return;
      }

      popup.location.replace(authUrl);
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setKontyraConnecting(false);
        void (async () => {
          try {
            const status = await apiGetKontyraStatus();
            if (status.connected && status.token && status.user) {
              setPendingKontyraUrl(null);
              onServerAuthSuccess(status.token, status.user);
              onAuthComplete();
            }
          } catch {
            // User closed popup without finishing sign-in
          }
        })();
      }, 500);
    } catch (err) {
      if (popup && !popup.closed) {
        popup.close();
      }
      setKontyraConnecting(false);
      setSsoFeedback({
        tone: 'error',
        message: formatUserFacingAuthError(err, 'Could not start Kontyra sign-in. Please try again.').message,
      });
    }
  };

  const handleKontyraClick = () => {
    if (mode === 'signup' && !acceptedLegalDocuments) {
      setSsoFeedback(null);
      setError(null);
      setPendingSsoProvider('kontyra');
      return;
    }
    void startKontyraFlow(mode === 'signup' && acceptedLegalDocuments);
  };

  const startGoogleFlow = async (acceptedLegal: boolean) => {
    setGoogleConnecting(true);
    setPendingKontyraUrl(null);
    setSsoFeedback(null);
    setError(null);
    try {
      await onGoogleSignIn(acceptedLegal);
      onAuthComplete();
    } catch (err) {
      const formatted = formatUserFacingAuthError(
        err,
        'Google sign-in could not be completed right now. Please try again or use Kontyra or email.'
      );
      setSsoFeedback({
        tone: formatted.isCancellation ? 'notice' : 'error',
        message: formatted.message,
      });
    } finally {
      setGoogleConnecting(false);
    }
  };

  const handleGoogleClick = () => {
    if (mode === 'signup' && !acceptedLegalDocuments) {
      setSsoFeedback(null);
      setError(null);
      setPendingSsoProvider('google');
      return;
    }
    void startGoogleFlow(mode === 'signup');
  };

  const handleCredentialSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = identifier.trim();
    if (!trimmedId || !signInPassword) {
      setError(
        signInMethod === 'username'
          ? 'Enter your username and password.'
          : 'Enter your email and password.'
      );
      return;
    }
    if (signInMethod === 'username') {
      const check = checkUsernameFormat(trimmedId);
      if (!check.valid) {
        setError(check.message || 'Enter a valid username.');
        return;
      }
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedId)) {
      setError('Enter a valid email address.');
      return;
    }

    setSubmitting(true);
    setSsoFeedback(null);
    setError(null);
    try {
      const result = await onSignInWithServer({
        mode: signInMethod,
        identifier: trimmedId,
        password: signInPassword,
      });
      onServerAuthSuccess(result.token, result.user);
      setSignInPassword('');
      onAuthComplete();
    } catch (serverErr) {
      const serverMsg = formatUserFacingAuthError(serverErr, 'Invalid credentials.').message;
      if (
        signInMethod === 'email' &&
        !serverMsg.includes('Google or Kontyra')
      ) {
        try {
          await onEmailFirebaseFallbackSignIn(trimmedId, signInPassword);
          setSignInPassword('');
          onAuthComplete();
          return;
        } catch {
          setError('Invalid email or password.');
          setSubmitting(false);
          return;
        }
      }
      setError(serverMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireLegalAcceptance()) return;
    const usernameCheck = checkUsernameFormat(username);
    if (!usernameCheck.valid) {
      setError(usernameCheck.message || 'Enter a valid username.');
      return;
    }
    if (usernameStatus.state === 'taken') {
      setError(usernameStatus.message || 'That username is already taken.');
      return;
    }
    const cleanUser = usernameCheck.normalized;

    if (fullName.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }

    const pwChecks = evaluatePasswordChecks(password, confirmPassword);
    if (!pwChecks.minLength) {
      setError('Password must be 8–128 characters.');
      return;
    }
    if (!pwChecks.hasMixedCase) {
      setError('Password must include both uppercase and lowercase letters.');
      return;
    }
    if (!pwChecks.hasNumber) {
      setError('Password must include at least one number.');
      return;
    }
    if (!pwChecks.matchesConfirm) {
      setError('Passwords do not match. Enter the same password twice.');
      return;
    }

    setSubmitting(true);
    setSsoFeedback(null);
    setError(null);
    try {
      const result = await onSignUpWithServer({
        username: cleanUser,
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        confirmPassword,
        acceptedLegalDocuments: true,
      });
      onServerAuthSuccess(result.token, result.user);
      setPassword('');
      setConfirmPassword('');
      onAuthComplete();
    } catch (err) {
      setError(formatUserFacingAuthError(err, 'Could not create account.').message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = (recoveryToken || '').trim();
    if (!token) {
      setError('Missing recovery token.');
      return;
    }
    const pwChecks = evaluatePasswordChecks(recoveryPassword, recoveryConfirmPassword);
    if (!pwChecks.minLength) {
      setError('Password must be 8–128 characters.');
      return;
    }
    if (!pwChecks.hasMixedCase) {
      setError('Password must include both uppercase and lowercase letters.');
      return;
    }
    if (!pwChecks.hasNumber) {
      setError('Password must include at least one number.');
      return;
    }
    if (!pwChecks.matchesConfirm) {
      setError('Passwords do not match. Enter the same password twice.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiCompleteRecoveryLink({
        token,
        newPassword: recoveryPassword,
        confirmPassword: recoveryConfirmPassword,
      });
      setRecoveryPassword('');
      setRecoveryConfirmPassword('');
      onServerAuthSuccess(res.token, res.user);
      onAuthComplete();
    } catch (err) {
      setError(
        formatUserFacingAuthError(
          err,
          'Could not reset your password. Ask support for a fresh recovery link.'
        ).message
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isBusy = submitting || googleConnecting || kontyraConnecting;

  const legalConsentBlock =
    mode === 'signup' ? (
      <div className="space-y-2">
        <div
          ref={consentCardRef}
          className={`rounded-xl border p-4 transition-colors ${
            acceptedLegalDocuments
              ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/20'
              : consentAttempted
                ? 'border-rose-400 bg-rose-50/80 ring-2 ring-rose-500/20 dark:border-rose-800 dark:bg-rose-950/25'
                : 'border-zinc-200 bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B]'
          }`}
        >
          <div className="flex items-start gap-3">
            <input
              ref={consentCheckboxRef}
              id="page-signup-legal-consent"
              type="checkbox"
              checked={acceptedLegalDocuments}
              onChange={(event) => {
                setAcceptedLegalDocuments(event.target.checked);
                setConsentAttempted(false);
                if (event.target.checked) {
                  setSsoFeedback(null);
                  setError(null);
                }
              }}
              aria-invalid={consentAttempted && !acceptedLegalDocuments}
              aria-describedby="page-signup-legal-help"
              aria-errormessage={
                consentAttempted && !acceptedLegalDocuments
                  ? 'page-signup-legal-error'
                  : undefined
              }
              className="mt-0.5 h-5 w-5 shrink-0 accent-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-600 dark:accent-white cursor-pointer"
            />
            <label
              htmlFor="page-signup-legal-consent"
              className="cursor-pointer text-sm font-medium leading-relaxed text-zinc-800 dark:text-zinc-200"
            >
              I agree to the Terms of Service and Privacy Policy.
            </label>
          </div>
          <p id="page-signup-legal-help" className="mt-2 pl-8 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            Please review both documents before creating your account.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 pl-8 text-xs">
            <a href="/terms" target="_blank" rel="noreferrer" className="font-semibold text-zinc-700 underline underline-offset-4 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white">
              Read Terms of Service
            </a>
            <a href="/privacy" target="_blank" rel="noreferrer" className="font-semibold text-zinc-700 underline underline-offset-4 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white">
              Read Privacy Policy
            </a>
          </div>
        </div>
        {consentAttempted && !acceptedLegalDocuments && (
          <p id="page-signup-legal-error" role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
            Agree to both documents to continue.
          </p>
        )}
      </div>
    ) : null;

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-16">
      <button
        type="button"
        onClick={onNavigateHome}
        className="mb-4 sm:mb-6 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Card Studio
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-12 items-start">
        {/* Left Context Panel */}
        <div className="lg:col-span-5 space-y-4 min-w-0">
          <div>
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              LogToCard · by Kontyra
            </p>
            <h1 className="mt-1.5 sm:mt-2 font-display text-xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              {mode === 'recover'
                ? 'Reset your password.'
                : mode === 'signin'
                  ? 'Sign in to your card workspace.'
                  : 'Create your LogToCard account.'}
            </h1>
            <p className="mt-2 sm:mt-3 text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {mode === 'recover'
                ? 'Choose a new strong password for your account. Once saved, you will be signed in immediately and this one-time link will expire.'
                : 'Save cards, archive older highlights, keep exported PNGs in the cloud, and manage your workspace across devices.'}
            </p>
          </div>
        </div>

        {/* Right Form Card */}
        <div className="lg:col-span-7 min-w-0 rounded-2xl border liquid-glass p-4 sm:p-8">
          {mode === 'recover' ? (
            recoveryState.status === 'loading' ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-zinc-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Validating recovery link…
              </div>
            ) : recoveryState.status === 'invalid' ? (
              <div className="space-y-4 py-4">
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/35 dark:text-rose-200">
                  {recoveryState.error || 'This recovery link is invalid or has expired.'}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onSwitchMode('signin')}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
                  >
                    Back to Sign in
                  </button>
                  {onOpenSupport && (
                    <button
                      type="button"
                      onClick={onOpenSupport}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 text-xs font-semibold text-zinc-900 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white cursor-pointer"
                    >
                      Contact Support
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleRecoverySubmit(e)} noValidate className="space-y-4">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300">
                  Resetting password for{' '}
                  <span className="font-semibold text-zinc-950 dark:text-white">
                    {recoveryState.fullName}
                  </span>{' '}
                  <span className="font-mono text-zinc-500">@{recoveryState.username}</span>
                  {recoveryState.expiresAtMs && (
                    <span className="block mt-0.5 text-[11px] text-zinc-500">
                      Link expires {new Date(recoveryState.expiresAtMs).toLocaleString()}.
                    </span>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="recover-new-password"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                    <input
                      id="recover-new-password"
                      type={showPassword ? 'text' : 'password'}
                      value={recoveryPassword}
                      onChange={(e) => setRecoveryPassword(e.target.value)}
                      placeholder="Min 8 characters"
                      className="w-full min-h-[44px] rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-11 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:ring-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="recover-confirm-password"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="recover-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    value={recoveryConfirmPassword}
                    onChange={(e) => setRecoveryConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full min-h-[44px] rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:ring-white"
                  />
                </div>

                <PasswordChecklist
                  password={recoveryPassword}
                  confirmPassword={recoveryConfirmPassword}
                />

                {error && (
                  <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[44px] rounded-lg bg-[#09090B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Saving password…' : 'Save Password & Sign In'}
                </button>
              </form>
            )
          ) : (
            <>
          {/* Top Mode Switcher */}
          <div className="mb-5 sm:mb-6 flex rounded-xl border border-zinc-200/80 liquid-glass-bar p-1 dark:border-white/10">
            <button
              type="button"
              onClick={() => onSwitchMode('signin')}
              className={`flex-1 min-h-[38px] rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('signup')}
              className={`flex-1 min-h-[38px] rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
              }`}
            >
              Create account
            </button>
          </div>

          {/* Primary SSO Providers: Google & Kontyra */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleGoogleClick}
              className="inline-flex w-full min-h-[44px] items-center justify-center gap-2.5 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-950 transition-colors hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:bg-zinc-900 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {googleConnecting ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
              )}
              {googleConnecting
                ? 'Connecting Google…'
                : mode === 'signup'
                  ? 'Sign up with Google'
                  : 'Google'}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={handleKontyraClick}
              className="inline-flex w-full min-h-[44px] items-center justify-center gap-2.5 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-950 transition-colors hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:bg-zinc-900 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {kontyraConnecting ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#09090B] text-[10px] font-bold text-white dark:bg-white dark:text-[#09090B] shrink-0">
                  K
                </span>
              )}
              {kontyraConnecting
                ? 'Connecting Kontyra…'
                : mode === 'signup'
                  ? 'Sign up with Kontyra'
                  : 'Sign in with Kontyra'}
            </button>
          </div>

          {ssoFeedback && (
            <div
              role={ssoFeedback.tone === 'error' ? 'alert' : 'status'}
              className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                ssoFeedback.tone === 'error'
                  ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/35 dark:text-rose-200'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300'
              }`}
            >
              <p>{ssoFeedback.message}</p>
              {pendingKontyraUrl && (
                <a
                  href={pendingKontyraUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex min-h-9 items-center justify-center rounded-lg bg-zinc-950 px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                >
                  Open Kontyra Sign-In
                </a>
              )}
            </div>
          )}

          <div className="my-4 sm:my-5 flex items-center gap-3 text-[11px] text-zinc-400">
            <div className="h-px flex-1 bg-zinc-200 dark:bg-[#27272A]" />
            <span>
              {mode === 'signin' ? 'or sign in with credentials' : 'or sign up with details'}
            </span>
            <div className="h-px flex-1 bg-zinc-200 dark:bg-[#27272A]" />
          </div>

          {mode === 'signup' ? (
            <form onSubmit={(e) => void handleSignUpSubmit(e)} noValidate className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="page-signup-username"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <input
                      id="page-signup-username"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="alexrivera"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 pr-9 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:ring-white"
                    />
                    {usernameStatus.state !== 'idle' && (
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">
                        {usernameStatus.state === 'checking' && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
                        )}
                        {usernameStatus.state === 'available' && (
                          <Check className="h-3.5 w-3.5 text-zinc-950 dark:text-white" />
                        )}
                        {(usernameStatus.state === 'taken' ||
                          usernameStatus.state === 'invalid') && (
                          <AlertCircle className="h-3.5 w-3.5 text-zinc-600 dark:text-zinc-300" />
                        )}
                      </span>
                    )}
                  </div>
                  {usernameStatus.message && (
                    <p
                      className={`mt-1 text-[11px] ${
                        usernameStatus.state === 'available'
                          ? 'text-zinc-700 dark:text-zinc-300'
                          : usernameStatus.state === 'checking'
                            ? 'text-zinc-400'
                            : 'font-medium text-zinc-900 dark:text-zinc-200'
                      }`}
                    >
                      {usernameStatus.message}
                    </p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="page-signup-fullname"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Full Name
                  </label>
                  <input
                    id="page-signup-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:ring-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="page-signup-email"
                  className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Email
                </label>
                <input
                  id="page-signup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@domain.com"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:ring-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="page-signup-password"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="page-signup-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 characters"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 pr-9 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:ring-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="page-signup-confirm-password"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <input
                      id="page-signup-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 pr-9 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:ring-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              {legalConsentBlock}

              {error && (
                <p role="alert" className="text-xs font-medium text-zinc-900 dark:text-zinc-200">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="w-full min-h-[44px] rounded-lg bg-[#09090B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Creating account...' : 'Create Account'}
              </button>
            </form>
          ) : (
            <div>
              {/* Username vs Email Tab Toggle */}
              <div className="mb-4 flex rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-[#27272A] dark:bg-[#09090B]">
                <button
                  type="button"
                  onClick={() => {
                    setSignInMethod('username');
                    setError(null);
                  }}
                  className={`flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    signInMethod === 'username'
                      ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                  }`}
                >
                  <User className="h-3.5 w-3.5" />
                  Username
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSignInMethod('email');
                    setError(null);
                  }}
                  className={`flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    signInMethod === 'email'
                      ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email
                </button>
              </div>

              <form onSubmit={(e) => void handleCredentialSignIn(e)} noValidate className="space-y-3.5">
                <div>
                  <label
                    htmlFor="page-signin-identifier"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    {signInMethod === 'username' ? 'Username' : 'Email address'}
                  </label>
                  <input
                    id="page-signin-identifier"
                    type={signInMethod === 'email' ? 'email' : 'text'}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={signInMethod === 'username' ? 'alexrivera' : 'alex@domain.com'}
                    className="w-full min-h-[44px] rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:ring-white"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="page-signin-password"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowForgotHelp((prev) => !prev)}
                      className="text-xs font-medium text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                    <input
                      id="page-signin-password"
                      type={showPassword ? 'text' : 'password'}
                      value={signInPassword}
                      onChange={(e) => setSignInPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-11 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:ring-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {showForgotHelp && (
                    <div className="mt-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-600 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300">
                      <p>
                        If you created your account with Google or Kontyra, use those buttons above to sign in — then add a backup password in Account.
                      </p>
                      <p className="mt-1.5">
                        If you lost your password, contact Support and our team will send you a one-time recovery link.
                      </p>
                      {onOpenSupport && (
                        <button
                          type="button"
                          onClick={onOpenSupport}
                          className="mt-2 inline-flex min-h-8 items-center rounded-md border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-100 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-white cursor-pointer"
                        >
                          Contact Support
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {error && (
                  <p role="alert" className="text-xs font-medium text-zinc-900 dark:text-zinc-200">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full min-h-[44px] rounded-lg bg-[#09090B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? 'Signing in...'
                    : signInMethod === 'username'
                      ? 'Sign in with Username'
                      : 'Sign in with Email'}
                </button>
              </form>
            </div>
          )}
            </>
          )}
        </div>
      </div>

      {pendingSsoProvider &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sso-legal-modal-title"
            onClick={() => setPendingSsoProvider(null)}
            className="fixed inset-0 z-[220] flex items-end justify-center bg-black/55 p-3 backdrop-blur-xs sm:items-center sm:p-4"
          >
            <div
              onClick={(event) => event.stopPropagation()}
              className="relative w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 text-left shadow-2xl dark:border-[#27272A] dark:bg-[#121215] sm:p-6"
            >
              <button
                type="button"
                onClick={() => setPendingSsoProvider(null)}
                aria-label="Close terms confirmation"
                className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-[#1E1E22] dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                {pendingSsoProvider === 'google'
                  ? 'Sign up with Google'
                  : 'Sign up with Kontyra'}
              </p>
              <h2
                id="sso-legal-modal-title"
                className="mt-1 font-display text-lg font-bold text-zinc-950 dark:text-white"
              >
                Accept terms to continue
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                Review our documents below, then check the box to immediately open{' '}
                {pendingSsoProvider === 'google' ? 'Google' : 'Kontyra'} sign-in.
              </p>

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
                <a
                  href="/terms"
                  target="_blank"
                  rel="noreferrer"
                  className="text-zinc-700 underline underline-offset-4 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
                >
                  Read Terms of Service
                </a>
                <a
                  href="/privacy"
                  target="_blank"
                  rel="noreferrer"
                  className="text-zinc-700 underline underline-offset-4 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
                >
                  Read Privacy Policy
                </a>
              </div>

              <label
                htmlFor="sso-modal-legal-consent"
                className="mt-4 flex min-h-[48px] cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 transition-colors hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:hover:border-zinc-600"
              >
                <input
                  id="sso-modal-legal-consent"
                  type="checkbox"
                  checked={false}
                  autoFocus
                  onChange={(event) => {
                    if (!event.target.checked) return;
                    const provider = pendingSsoProvider;
                    setAcceptedLegalDocuments(true);
                    setConsentAttempted(false);
                    setSsoFeedback(null);
                    setError(null);
                    setPendingSsoProvider(null);
                    if (provider === 'google') {
                      void startGoogleFlow(true);
                    } else if (provider === 'kontyra') {
                      void startKontyraFlow(true);
                    }
                  }}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-600 dark:accent-white cursor-pointer"
                />
                <span className="text-sm font-medium leading-relaxed text-zinc-900 dark:text-zinc-100">
                  I agree to the Terms of Service and Privacy Policy and want to continue with{' '}
                  {pendingSsoProvider === 'google' ? 'Google' : 'Kontyra'}.
                </span>
              </label>

              <button
                type="button"
                onClick={() => setPendingSsoProvider(null)}
                className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center rounded-lg border border-zinc-200 bg-white px-4 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-zinc-900 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};
