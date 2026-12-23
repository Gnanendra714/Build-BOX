import { FormEvent, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  CreditCard,
  FileText,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import { BrandMark } from './BrandMark';
import welcomeHeroImg from '../assets/images/billbox_welcome_hero_1796922358891.jpg';

type AuthMode = 'login' | 'signup' | 'forgot';

export function AuthLanding() {
  const {
    supabaseConfigured,
    isPasswordRecovery,
    signInWithEmail,
    signUpWithEmail,
    resendVerificationEmail,
    sendPasswordResetEmail,
    updatePassword,
    signInWithGoogle,
    authError,
  } = useBillBox();

  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setNotice(null);

    if (isPasswordRecovery) {
      if (password.length < 8) {
        setLocalError('New password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await updatePassword(password);
        if (res.ok) {
          setNotice(res.message || 'Password updated. You can now access your vault.');
          setPassword('');
          setConfirmPassword('');
        } else {
          setLocalError(res.message || 'Unable to update password.');
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim()) {
      setLocalError('Please enter your email address.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'forgot') {
        const res = await sendPasswordResetEmail(email);
        if (res.ok) setNotice(res.message || 'Password reset email sent.');
        else setLocalError(res.message || 'Unable to send reset email.');
        return;
      }

      if (password.length < 8) {
        setLocalError('Password must be at least 8 characters long.');
        return;
      }

      if (mode === 'signup') {
        if (!fullName.trim()) {
          setLocalError('Please enter your full name.');
          return;
        }
        const res = await signUpWithEmail(email, password, fullName);
        if (res.ok) {
          setNotice(res.message || 'Account created.');
          if (res.needsEmailConfirmation) {
            setPendingVerifyEmail(email.trim());
            setMode('login');
          }
        } else {
          setLocalError(res.message || 'Unable to create account.');
        }
      } else {
        const res = await signInWithEmail(email, password);
        if (!res.ok) {
          setLocalError(res.message || 'Unable to sign in.');
          if ((res.message || '').toLowerCase().includes('confirm')) {
            setPendingVerifyEmail(email.trim());
          }
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    const target = pendingVerifyEmail || email.trim();
    if (!target) return;
    setSubmitting(true);
    setLocalError(null);
    try {
      const res = await resendVerificationEmail(target);
      if (res.ok) setNotice(res.message || 'Verification email sent.');
      else setLocalError(res.message || 'Unable to resend verification email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-5 py-3 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2 shrink-0">
            <BrandMark className="w-7 h-7" />
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Bill Box
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600">
            <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap">
              Receipt Vault
            </a>
            <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap">
              Warranties
            </a>
            <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap">
              Payments
            </a>
            <a href="#security" className="hover:text-slate-900 transition-colors whitespace-nowrap">
              Security
            </a>
          </nav>

          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setLocalError(null);
              setNotice(null);
            }}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {mode === 'login' ? 'Create Account' : 'Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-5 py-8 lg:py-10 flex flex-col justify-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-6 flex flex-col justify-center pt-2">
            <p className="text-xs font-semibold tracking-wide text-violet-700 mb-2">
              Personal Household Asset &amp; Payment Manager
            </p>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15] mb-3">
              Every bill remembered. Every warranty protected. Every payment on time.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-lg mb-5">
              Store purchase bills privately, track automatic warranty countdowns, manage EMI schedules in INR (₹), and stay ahead of credit card due dates in one secure household vault.
            </p>

            <div className="relative w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100 max-h-[230px] hidden lg:block">
              <img
                src={welcomeHeroImg}
                alt="Bill Box household organizer portfolio and warranty documentation"
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-4">
              <span>Supabase Auth &amp; RLS isolation</span>
              <span aria-hidden="true">·</span>
              <span>Private receipt storage</span>
              <span aria-hidden="true">·</span>
              <span>INR (₹) &amp; IST defaults</span>
            </div>
          </div>

          <div className="lg:col-span-6 w-full max-w-md lg:ml-auto">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6">
              {!supabaseConfigured ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Supabase Configuration Required</p>
                      <p className="mt-1 text-amber-800 leading-relaxed">
                        Connect your Supabase project by setting{' '}
                        <code className="font-mono bg-amber-100 px-1 rounded">VITE_SUPABASE_URL</code>{' '}
                        and{' '}
                        <code className="font-mono bg-amber-100 px-1 rounded">VITE_SUPABASE_PUBLISHABLE_KEY</code>{' '}
                        (or legacy <code className="font-mono bg-amber-100 px-1 rounded">VITE_SUPABASE_ANON_KEY</code>){' '}
                        in your environment (copy <code className="font-mono">.env.example</code> to{' '}
                        <code className="font-mono">.env.local</code>) and restarting the dev server.
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    No fake accounts or local fallback storage are used. Once your Supabase credentials are added, run the SQL migrations in{' '}
                    <code className="font-mono text-slate-700">supabase/migrations/</code> to initialize the database and private storage buckets.
                  </p>
                </div>
              ) : (
                <>
                  <div className="mb-4">
                    <h2 className="text-lg font-bold text-slate-900">
                      {isPasswordRecovery
                        ? 'Set a new password'
                        : mode === 'login'
                        ? 'Sign in to Bill Box'
                        : mode === 'signup'
                        ? 'Create your private vault'
                        : 'Reset your password'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {isPasswordRecovery
                        ? 'Choose a strong password with at least 8 characters.'
                        : mode === 'login'
                        ? 'Access your receipts, warranties, EMIs, and card due dates.'
                        : mode === 'signup'
                        ? 'Start with a clean, private database. Zero demo records.'
                        : 'We will send a password reset link to your registered email.'}
                    </p>
                  </div>

                  {displayedError && (
                    <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{displayedError}</span>
                    </div>
                  )}

                  {notice && (
                    <div className="mb-3 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{notice}</span>
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-3">
                    {!isPasswordRecovery && mode === 'signup' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Full Name
                        </label>
                        <input
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Enter your name"
                          autoComplete="name"
                          required
                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
                        />
                      </div>
                    )}

                    {!isPasswordRecovery && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Email Address
                        </label>
                        <div className="relative">
                          <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@domain.com"
                            autoComplete="email"
                            required
                            className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
                          />
                        </div>
                      </div>
                    )}

                    {(isPasswordRecovery || mode === 'login' || mode === 'signup') && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          {isPasswordRecovery ? 'New Password' : 'Password'}
                        </label>
                        <div className="relative">
                          <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder={mode === 'login' ? 'Enter your password' : 'Minimum 8 characters'}
                            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                            required
                            minLength={8}
                            className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
                          />
                        </div>
                      </div>
                    )}

                    {isPasswordRecovery && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Confirm New Password
                        </label>
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          autoComplete="new-password"
                          required
                          minLength={8}
                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {submitting
                        ? 'Please wait...'
                        : isPasswordRecovery
                        ? 'Update Password'
                        : mode === 'login'
                        ? 'Sign In'
                        : mode === 'signup'
                        ? 'Create Account'
                        : 'Send Reset Link'}
                    </button>
                  </form>

                  {pendingVerifyEmail && !isPasswordRecovery && (
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={submitting}
                      className="w-full mt-2 py-2 text-[11px] font-medium text-violet-700 hover:text-violet-800 underline cursor-pointer"
                    >
                      Resend verification email to {pendingVerifyEmail}
                    </button>
                  )}

                  {!isPasswordRecovery && (
                    <>
                      <div className="my-4 flex items-center gap-3">
                        <div className="flex-1 h-px bg-slate-200" />
                        <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">
                          Or
                        </span>
                        <div className="flex-1 h-px bg-slate-200" />
                      </div>

                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={submitting}
                        className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="currentColor"
                            d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                          />
                        </svg>
                        Continue with Google
                      </button>

                      <div className="mt-4 flex items-center justify-between text-[11px] text-slate-600">
                        {mode === 'login' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setMode('forgot');
                                setLocalError(null);
                                setNotice(null);
                              }}
                              className="hover:text-slate-900 cursor-pointer"
                            >
                              Forgot password?
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMode('signup');
                                setLocalError(null);
                                setNotice(null);
                              }}
                              className="font-semibold text-violet-700 hover:text-violet-800 cursor-pointer"
                            >
                              Create account
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setMode('login');
                              setLocalError(null);
                              setNotice(null);
                            }}
                            className="font-semibold text-violet-700 hover:text-violet-800 cursor-pointer"
                          >
                            Back to Sign In
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <section id="features" className="mt-10 pt-7 border-t border-slate-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 bg-white">
              <FileText className="w-4 h-4 text-violet-700 mb-2" />
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Digital Receipt Vault</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Store JPG, PNG, or PDF purchase invoices in private encrypted storage with short-lived signed URLs.
              </p>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 bg-white">
              <ShieldCheck className="w-4 h-4 text-emerald-600 mb-2" />
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Warranty Tracker</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Track brand, model, start date, and automatic expiry countdowns with 30-day alerts.
              </p>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 bg-white">
              <CreditCard className="w-4 h-4 text-slate-900 mb-2" />
              <h2 className="text-sm font-semibold text-slate-900 mb-1">EMI &amp; Card Schedules</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Track loan instalments, total payable, card networks, and statement dates with 4-digit masking.
              </p>
            </div>
            <div id="security" className="p-4 rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center gap-1.5 mb-2">
                <BellRing className="w-4 h-4 text-amber-600" />
                <Lock className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Private PostgreSQL RLS</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Supabase Row Level Security keeps every bill, warranty, and payment strictly scoped to your account.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
