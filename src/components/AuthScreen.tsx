import { useState, type FormEvent } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Sparkles,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import {
  loginExampleUser,
  loginWorkspaceOrAdmin,
  removeExampleUsers,
  setupAdminFromLogin,
  submitWorkspaceSignup,
  type LoginAuthResponse,
} from '../services/workspaceClient';
import type { SignupRequest, ThemeMode } from '../types';
import { WorkspaceBackdrop } from './WorkspaceBackdrop';

const HIDE_EXAMPLE_BTN_KEY = 'tosay_hide_example_controls';

interface AuthScreenProps {
  theme: ThemeMode;
  onAdminLogin: (payload: Extract<LoginAuthResponse, { role: 'admin' }>) => void;
  onWorkspaceUserLogin: (uid: string) => Promise<void>;
  onWorkspacePendingSignup: (
    uid: string,
    status: 'pending' | 'rejected',
    request: SignupRequest,
  ) => void;
}

export function AuthScreen({
  theme,
  onAdminLogin,
  onWorkspaceUserLogin,
  onWorkspacePendingSignup,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmAdminPw, setConfirmAdminPw] = useState('');
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [exampleBusy, setExampleBusy] = useState(false);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [hideExampleControls, setHideExampleControls] = useState(() => {
    try {
      return localStorage.getItem(HIDE_EXAMPLE_BTN_KEY) === '1';
    } catch {
      return false;
    }
  });

  const handleGoogleLogin = async () => {
    setError('');
    setNotice('');
    setGoogleBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in popup was closed before completing.');
      } else if (code === 'auth/network-request-failed') {
        setError('Unable to reach Google sign-in right now. Use email/username sign in below.');
      } else {
        setError(err instanceof Error ? err.message : 'Google sign-in could not be completed.');
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSignInSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (needsAdminSetup) {
      if (password.length < 8) {
        setError('Admin password must be at least 8 characters long.');
        return;
      }
      if (confirmAdminPw !== password) {
        setError('Admin passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await setupAdminFromLogin(password);
        onAdminLogin(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to complete admin setup.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!identifier.trim() || !password) {
      setError('Enter your username or email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await loginWorkspaceOrAdmin(identifier.trim(), password);
      if (res.role === 'admin') {
        onAdminLogin(res);
        return;
      }
      if (res.role === 'admin_setup_required') {
        setNeedsAdminSetup(true);
        setConfirmAdminPw('');
        return;
      }
      if (res.role === 'user') {
        await onWorkspaceUserLogin(res.uid);
        return;
      }
      onWorkspacePendingSignup(res.uid, res.role, res.request);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!displayName.trim()) {
      setError('Display name is required.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const req = await submitWorkspaceSignup({
        displayName: displayName.trim(),
        username: username.trim(),
        email: email.trim(),
        password,
      });
      onWorkspacePendingSignup(req.uid, 'pending', req);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit registration.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExampleLogin = async () => {
    setError('');
    setNotice('');
    setExampleBusy(true);
    try {
      const { uid } = await loginExampleUser();
      await onWorkspaceUserLogin(uid);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open example account.');
    } finally {
      setExampleBusy(false);
    }
  };

  const handleRemoveExampleUsers = async () => {
    setError('');
    setNotice('');
    setRemoveBusy(true);
    try {
      await removeExampleUsers();
      setNotice('All example users and sample data have been removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove example users.');
    } finally {
      setRemoveBusy(false);
    }
  };

  const handleDismissExampleButton = () => {
    setHideExampleControls(true);
    try {
      localStorage.setItem(HIDE_EXAMPLE_BTN_KEY, '1');
    } catch {
      // Ignore storage error
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-y-auto flex items-center justify-center p-4 sm:p-6 bg-[#070b14] text-slate-100">
      <WorkspaceBackdrop
        wallpaperId={theme === 'dark' ? 'celestial-silk' : 'velvet-horizon'}
        theme="dark"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[#050811]/65 backdrop-blur-[2px] pointer-events-none"
      />

      <div className="relative z-10 w-full max-w-[440px] rounded-3xl bg-[#0c111e]/95 backdrop-blur-xl border border-slate-800/90 shadow-2xl p-6 sm:p-8 space-y-6">
        {/* Brand Header */}
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-teal-600 text-white text-xs font-bold flex items-center justify-center shadow-sm">
              TS
            </span>
            <span className="text-sm font-semibold tracking-tight text-slate-200">
              TO SAY
            </span>
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-white">
            {mode === 'signin' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            {mode === 'signin'
              ? 'Sign in to continue to your conversations and calls.'
              : 'Request access to join TO SAY posts, reels, and messaging.'}
          </p>
        </div>

        {/* Google Auth CTA */}
        <button
          type="button"
          disabled={googleBusy || submitting}
          onClick={() => void handleGoogleLogin()}
          className="w-full h-11 rounded-xl bg-[#111827] hover:bg-[#172033] disabled:opacity-60 border border-slate-700/90 text-sm font-semibold text-white inline-flex items-center justify-center gap-2.5 transition-colors"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"
            />
          </svg>
          <span>{googleBusy ? 'Connecting to Google...' : 'Continue with Google'}</span>
        </button>

        {/* Divider */}
        <div className="relative flex items-center justify-center">
          <div className="absolute inset-x-0 h-px bg-slate-800" />
          <span className="relative px-3 bg-[#0c111e] text-xs text-slate-400">
            or continue with email
          </span>
        </div>

        {/* Sign In / Create Account Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#121826] border border-slate-800/80">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError('');
              setNotice('');
              setNeedsAdminSetup(false);
            }}
            className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'signin'
                ? 'bg-[#1c263b] text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
              setNotice('');
              setNeedsAdminSetup(false);
            }}
            className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'signup'
                ? 'bg-[#1c263b] text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Create Account
          </button>
        </div>

        {/* Feedback Alerts */}
        {error && (
          <div className="rounded-xl bg-rose-950/50 border border-rose-500/70 px-3.5 py-2.5 text-xs text-rose-300 leading-relaxed">
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/60 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Form */}
        {mode === 'signin' ? (
          <form onSubmit={handleSignInSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-200">
                Email Address or Username
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoComplete="username"
                  required
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (needsAdminSetup) setNeedsAdminSetup(false);
                  }}
                  placeholder="name@company.com or username"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#111827] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-200">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#111827] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsAdminSetup && (
              <div className="space-y-2 rounded-xl bg-teal-950/35 border border-teal-700/60 p-3.5">
                <p className="text-xs text-teal-200 leading-relaxed">
                  First-time admin setup: confirm this password to save it and enter the Admin Panel.
                </p>
                <div className="relative">
                  <Lock className="w-4 h-4 text-teal-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmAdminPw}
                    onChange={(e) => setConfirmAdminPw(e.target.value)}
                    placeholder="Confirm admin password"
                    className="w-full h-10 pl-10 pr-3.5 rounded-xl bg-[#0d1422] border border-teal-600/60 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || googleBusy}
              className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-sm font-semibold transition-colors"
            >
              {submitting
                ? 'Signing In...'
                : needsAdminSetup
                  ? 'Confirm & Enter Admin Panel'
                  : 'Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignUpSubmit} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-200">
                  Display Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Jordan Lee"
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#111827] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-200">
                  Username
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="jordan_lee"
                  className="w-full h-10 px-3 rounded-xl bg-[#111827] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-200">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full h-10 pl-10 pr-3.5 rounded-xl bg-[#111827] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-200">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full h-10 pl-10 pr-10 rounded-xl bg-[#111827] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Sign-up requests go to Admin Notifications and complete only once accepted.
            </p>

            <button
              type="submit"
              disabled={submitting || googleBusy}
              className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-sm font-semibold transition-colors"
            >
              {submitting ? 'Submitting Request...' : 'Create Account'}
            </button>
          </form>
        )}

        {/* Example Button & Remove Button */}
        {!hideExampleControls && (
          <div className="pt-4 border-t border-slate-800/90 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">
                Quick Preview
              </span>
              <button
                type="button"
                onClick={handleDismissExampleButton}
                title="Remove this button from login screen"
                aria-label="Remove Example button"
                className="w-6 h-6 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-slate-800 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={exampleBusy || removeBusy || submitting}
                onClick={() => void handleExampleLogin()}
                className="h-10 px-3 rounded-xl bg-[#162033] hover:bg-[#1e2c44] disabled:opacity-60 border border-slate-700/80 text-xs font-semibold text-teal-300 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{exampleBusy ? 'Loading...' : 'Example'}</span>
              </button>
              <button
                type="button"
                disabled={removeBusy || exampleBusy || submitting}
                onClick={() => void handleRemoveExampleUsers()}
                className="h-10 px-3 rounded-xl bg-transparent hover:bg-rose-950/40 disabled:opacity-60 border border-slate-700/80 hover:border-rose-700/70 text-xs font-semibold text-rose-300 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>{removeBusy ? 'Removing...' : 'Remove Example'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
