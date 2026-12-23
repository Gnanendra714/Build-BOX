import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
} from 'lucide-react';
import { useBillBox } from '../context/BillBoxContext';
import {
  CURRENCY_OPTIONS,
  DATE_FORMAT_OPTIONS,
  DEFAULT_DATE_FORMAT,
  DEFAULT_REMINDER_INTERVALS,
  DEFAULT_TIMEZONE,
  REMINDER_INTERVAL_OPTIONS,
  TIMEZONE_OPTIONS,
  type CurrencyCode,
  type DateFormatOption,
} from '../types/billbox';
import { isSafeAssetUrl } from '../utils/dates';
import {
  disableBrowserPushForUser,
  enableBrowserPushForUser,
  getPushEnvironmentStatus,
  type PushStatusResult,
} from '../utils/pushNotifications';

export function SettingsView() {
  const {
    profile,
    user,
    currency,
    dateFormat,
    updateUserPreferences,
    updateAccountProfile,
    updatePassword,
    deleteAccount,
    signOutUser,
  } = useBillBox();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [pushStatus, setPushStatus] = useState<PushStatusResult | null>(null);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const [prefError, setPrefError] = useState<string | null>(null);
  const [togglingPush, setTogglingPush] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile?.displayName || user?.displayName || '');
  }, [profile?.displayName, user?.displayName]);

  useEffect(() => {
    getPushEnvironmentStatus().then(setPushStatus);
  }, []);

  const warrantyEnabled = profile?.warrantyRemindersEnabled ?? true;
  const emiEnabled = profile?.emiRemindersEnabled ?? true;
  const cardEnabled = profile?.cardRemindersEnabled ?? true;
  const emailEnabled = profile?.emailRemindersEnabled ?? false;
  const pushEnabled = profile?.pushRemindersEnabled ?? false;
  const selectedIntervals =
    profile?.reminderIntervals && profile.reminderIntervals.length > 0
      ? profile.reminderIntervals
      : DEFAULT_REMINDER_INTERVALS;
  const timezone = profile?.timezone || DEFAULT_TIMEZONE;
  const activeDateFormat = dateFormat || DEFAULT_DATE_FORMAT;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileFeedback(null);
    if (!displayName.trim()) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    setSavingProfile(true);
    try {
      await updateAccountProfile({ displayName });
      setProfileFeedback('Profile updated.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileError(null);
    setProfileFeedback(null);
    setSavingProfile(true);
    try {
      await updateAccountProfile({ photoFile: file });
      setProfileFeedback('Profile photo uploaded privately.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setSavingProfile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordFeedback(null);
    if (newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await updatePassword(newPassword);
      if (res.ok) {
        setPasswordFeedback(res.message || 'Password updated.');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setPasswordError(res.message || 'Unable to change password.');
      }
    } finally {
      setSavingPassword(false);
    }
  };

  const applyPreferenceUpdate = async (
    updates: Parameters<typeof updateUserPreferences>[0]
  ) => {
    setPrefError(null);
    try {
      await updateUserPreferences(updates);
    } catch (err) {
      setPrefError(err instanceof Error ? err.message : 'Unable to save preference.');
    }
  };

  const handleToggleInterval = async (days: number) => {
    const exists = selectedIntervals.includes(days);
    const next = exists
      ? selectedIntervals.filter((d) => d !== days)
      : [...selectedIntervals, days].sort((a, b) => b - a);
    await applyPreferenceUpdate({ reminderIntervals: next });
  };

  const handleTogglePush = async (enable: boolean) => {
    if (!user) return;
    setPushFeedback(null);
    setTogglingPush(true);
    try {
      if (!enable) {
        await disableBrowserPushForUser(user.uid);
        await updateUserPreferences({ pushRemindersEnabled: false });
        setPushFeedback('Browser push notifications disabled for this device.');
      } else {
        const res = await enableBrowserPushForUser(user.uid);
        setPushFeedback(res.message);
        await updateUserPreferences({ pushRemindersEnabled: res.ok });
        const refreshed = await getPushEnvironmentStatus();
        setPushStatus(refreshed);
      }
    } catch (err) {
      setPushFeedback(
        err instanceof Error ? err.message : 'Unable to save push notification preference.'
      );
    } finally {
      setTogglingPush(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteError(null);
    setDeletingAccount(true);
    try {
      const res = await deleteAccount(deleteText);
      if (!res.ok) {
        setDeleteError(res.message || 'Unable to delete account.');
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete account.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleSignOut = async () => {
    setProfileError(null);
    try {
      await signOutUser();
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to sign out.');
    }
  };

  const avatarSrc = profile?.photoURL || user?.photoURL || '';

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-lg font-bold tracking-tight text-slate-900">
          Account &amp; Notification Settings
        </h1>
        <p className="text-xs text-slate-600 mt-0.5">
          Manage your profile, password, INR &amp; date format defaults, reminders, and privacy controls.
        </p>
      </div>

      {/* Account Profile Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              {avatarSrc && isSafeAssetUrl(avatarSrc) ? (
                <img
                  src={avatarSrc}
                  alt={profile?.displayName || 'User avatar'}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  className="w-12 h-12 rounded-full object-cover border border-slate-200"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-slate-900 text-white flex items-center justify-center">
                  <User className="w-5 h-5" />
                </div>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={savingProfile}
                title="Upload profile photo"
                aria-label="Upload profile photo"
                className="absolute -bottom-1 -right-1 p-1 rounded-full bg-violet-700 text-white hover:bg-violet-600 border border-white shadow-sm cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3 h-3" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarSelected}
                className="hidden"
              />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {profile?.displayName || user?.displayName || 'Household Account'}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {profile?.email || user?.email}{' '}
                {user?.emailConfirmed ? '· Verified email' : '· Pending verification'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>

        <form onSubmit={handleSaveProfile} className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-end gap-2.5">
          <div className="flex-1">
            <label htmlFor="pref-display-name" className="block text-[11px] font-semibold text-slate-700 mb-1">
              Display Name
            </label>
            <input
              id="pref-display-name"
              type="text"
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/20 focus:border-violet-600"
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 cursor-pointer shrink-0"
          >
            {savingProfile ? 'Saving...' : 'Save Name'}
          </button>
        </form>

        {profileError && <p className="text-xs text-red-600">{profileError}</p>}
        {profileFeedback && (
          <p className="text-xs text-emerald-700 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {profileFeedback}
          </p>
        )}
      </div>

      {/* Password Update */}
      <form onSubmit={handlePasswordChange} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-violet-700" />
          <h2 className="text-sm font-semibold text-slate-900">Change Password</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 chars)"
            autoComplete="new-password"
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
          />
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            autoComplete="new-password"
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs">
            {passwordError && <span className="text-red-600">{passwordError}</span>}
            {passwordFeedback && <span className="text-emerald-700">{passwordFeedback}</span>}
          </div>
          <button
            type="submit"
            disabled={savingPassword}
            className="px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-60 cursor-pointer"
          >
            {savingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>

      {/* Reminder Preferences */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-violet-700" />
          <h2 className="text-sm font-semibold text-slate-900">Reminder Preferences</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="flex items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50 text-xs">
            <span className="font-medium text-slate-800">Warranty Reminders</span>
            <input
              type="checkbox"
              checked={warrantyEnabled}
              onChange={(e) =>
                applyPreferenceUpdate({ warrantyRemindersEnabled: e.target.checked })
              }
              className="w-4 h-4 accent-violet-700"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50 text-xs">
            <span className="font-medium text-slate-800">EMI Reminders</span>
            <input
              type="checkbox"
              checked={emiEnabled}
              onChange={(e) =>
                applyPreferenceUpdate({ emiRemindersEnabled: e.target.checked })
              }
              className="w-4 h-4 accent-violet-700"
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50 text-xs">
            <span className="font-medium text-slate-800">Credit Card Reminders</span>
            <input
              type="checkbox"
              checked={cardEnabled}
              onChange={(e) =>
                applyPreferenceUpdate({ cardRemindersEnabled: e.target.checked })
              }
              className="w-4 h-4 accent-violet-700"
            />
          </label>
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-2">
          <p className="text-xs font-semibold text-slate-800">Preferred Reminder Intervals</p>
          <div className="flex flex-wrap gap-2">
            {REMINDER_INTERVAL_OPTIONS.map((opt) => {
              const active = selectedIntervals.includes(opt.days);
              return (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => handleToggleInterval(opt.days)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-violet-600 bg-violet-50 text-violet-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500 shrink-0" />
            <div>
              <label htmlFor="pref-timezone" className="text-xs font-semibold text-slate-800">
                Reminder Timezone
              </label>
              <p className="text-[11px] text-slate-500">
                Used for daily due-date checks (default: Asia/Kolkata)
              </p>
            </div>
          </div>
          <select
            id="pref-timezone"
            value={timezone}
            onChange={(e) => applyPreferenceUpdate({ timezone: e.target.value })}
            className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg"
          >
            {TIMEZONE_OPTIONS.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </select>
        </div>

        <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-start justify-between gap-3 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
            <div className="flex items-start gap-2.5">
              <Mail className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-slate-900">Email Notifications</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {user?.emailConfirmed
                    ? `Dispatched to ${user.email} once RESEND_API_KEY or SMTP_RELAY_URL and EMAIL_FROM are configured in Supabase Edge Functions.`
                    : 'Verify your email address to enable email reminders.'}
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              disabled={!user?.emailConfirmed}
              checked={emailEnabled}
              onChange={(e) =>
                applyPreferenceUpdate({ emailRemindersEnabled: e.target.checked })
              }
              className="w-4 h-4 accent-violet-700 mt-0.5"
            />
          </label>

          <label className="flex items-start justify-between gap-3 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
            <div className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-slate-900">Browser Web Push</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {pushStatus === null
                    ? 'Checking Web Push support...'
                    : !pushStatus.supported
                    ? 'Not supported in this browser or embedded frame.'
                    : pushStatus.permission === 'denied'
                    ? 'Permission blocked in browser settings.'
                    : pushStatus.hasVapidKey
                    ? `Web Push ready (${pushStatus.permission}).`
                    : 'Configure VITE_WEB_PUSH_VAPID_PUBLIC_KEY to complete Web Push setup.'}
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              disabled={togglingPush || (pushStatus !== null && !pushStatus.supported)}
              checked={pushEnabled}
              onChange={(e) => handleTogglePush(e.target.checked)}
              className="w-4 h-4 accent-violet-700 mt-0.5"
            />
          </label>
        </div>

        {prefError && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {prefError}
          </div>
        )}

        {pushFeedback && (
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
            {pushFeedback}
          </div>
        )}
      </div>

      {/* Regional Display Preferences */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Currency &amp; Date Format</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Defaults to Indian Rupee (INR / ₹) with Indian numbering and DD MMM YYYY dates.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {CURRENCY_OPTIONS.map((opt) => (
            <button
              key={opt.code}
              type="button"
              onClick={() => applyPreferenceUpdate({ currency: opt.code as CurrencyCode })}
              className={`px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                currency === opt.code
                  ? 'border-violet-600 bg-violet-50 text-violet-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
            <label htmlFor="pref-date-format" className="text-xs font-semibold text-slate-800">
              Date Display Format
            </label>
          </div>
          <select
            id="pref-date-format"
            value={activeDateFormat}
            onChange={(e) =>
              applyPreferenceUpdate({ dateFormat: e.target.value as DateFormatOption })
            }
            className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg"
          >
            {DATE_FORMAT_OPTIONS.map((fmt) => (
              <option key={fmt.value} value={fmt.value}>
                {fmt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Security Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
        <div>
          <h2 className="text-xs font-semibold text-slate-900">
            Private Supabase PostgreSQL &amp; Storage Isolation
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
            Every product, receipt, warranty, EMI, credit card, and notification record is protected by Supabase Row Level Security. Uploaded receipts reside in a private bucket accessible only via short-lived signed URLs for your account.
          </p>
        </div>
      </div>

      {/* Danger Zone: Delete Account */}
      <div className="bg-white border border-red-200 rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-xs font-semibold text-red-900">Delete Account</h2>
              <p className="text-[11px] text-red-700/80 mt-0.5">
                Permanently remove your account, uploaded receipts, warranties, EMIs, credit cards, and notification history. This cannot be undone.
              </p>
            </div>
          </div>
          {!showDeleteConfirm && (
            <button
              type="button"
              onClick={() => {
                setShowDeleteConfirm(true);
                setDeleteText('');
                setDeleteError(null);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Account
            </button>
          )}
        </div>

        {showDeleteConfirm && (
          <div className="pt-3 border-t border-red-100 space-y-2.5">
            <p className="text-xs text-slate-700">
              Type <code className="font-mono font-bold text-red-700">DELETE</code> to permanently delete your Bill Box account:
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={deleteText}
                onChange={(e) => setDeleteText(e.target.value)}
                placeholder="Type DELETE"
                className="px-3 py-1.5 text-xs font-mono border border-red-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20"
              />
              <button
                type="button"
                disabled={deletingAccount || deleteText.trim() !== 'DELETE'}
                onClick={handleDeleteAccount}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {deletingAccount ? 'Deleting...' : 'Confirm Permanent Deletion'}
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
            </div>
            {deleteError && <p className="text-xs text-red-700">{deleteError}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
