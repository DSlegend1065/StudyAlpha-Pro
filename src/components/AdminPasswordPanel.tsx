import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  RotateCcw,
  Save,
  ShieldCheck
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  AdminPasswordConfig,
  readCachedAdminPasswordConfig,
  resetAdminPortalPasswordToDefault,
  saveCustomAdminPortalPassword,
  subscribeToAdminPasswordConfig
} from '../services/adminPasswordService';

function formatUpdatedAt(iso: string): string {
  if (!iso) return 'Not customized yet';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

export const AdminPasswordPanel: React.FC = () => {
  const { authUser, soundEnabled, hapticsEnabled, showToast } = useStudy();

  const [config, setConfig] = useState<AdminPasswordConfig>(() => readCachedAdminPasswordConfig());
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordHint, setPasswordHint] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [successText, setSuccessText] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeToAdminPasswordConfig((next) => {
      setConfig(next);
    });
    return () => unsub();
  }, []);

  const updatedByLabel = authUser?.email || authUser?.displayName || 'Developer';

  const handleSaveCustomPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    setSuccessText(null);

    const cleanNew = newPassword.trim();
    const cleanConfirm = confirmPassword.trim();

    if (cleanNew.length < 4) {
      setErrorText('Password must be at least 4 characters long.');
      triggerHaptic('error', hapticsEnabled);
      return;
    }
    if (cleanNew.length > 64) {
      setErrorText('Password cannot exceed 64 characters.');
      triggerHaptic('error', hapticsEnabled);
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setErrorText('Passwords do not match. Please re-enter carefully.');
      triggerHaptic('error', hapticsEnabled);
      return;
    }

    setIsSaving(true);
    playSound('click', soundEnabled);

    try {
      const saved = await saveCustomAdminPortalPassword(cleanNew, updatedByLabel, passwordHint);
      setConfig(saved);
      setNewPassword('');
      setConfirmPassword('');
      setPasswordHint('');
      setConfirmResetOpen(false);
      setSuccessText('Custom Admin Portal password saved and synced live across all devices.');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Admin Portal password updated!', 'success');
    } catch (err) {
      const msg =
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Could not save password right now. Please try again.';
      setErrorText(msg);
      triggerHaptic('error', hapticsEnabled);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefault = async () => {
    setErrorText(null);
    setSuccessText(null);
    setIsResetting(true);
    playSound('click', soundEnabled);

    try {
      const resetCfg = await resetAdminPortalPasswordToDefault(updatedByLabel);
      setConfig(resetCfg);
      setConfirmResetOpen(false);
      setSuccessText('Admin Portal password restored to default access codes.');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Restored default Admin Portal password.', 'info');
    } catch {
      setErrorText('Could not reset password right now.');
      triggerHaptic('error', hapticsEnabled);
    } finally {
      setIsResetting(false);
    }
  };

  const strengthLabel =
    newPassword.trim().length === 0
      ? null
      : newPassword.trim().length < 6
      ? 'Basic'
      : /[A-Za-z]/.test(newPassword) && /\d/.test(newPassword) && newPassword.trim().length >= 8
      ? 'Strong'
      : 'Good';

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-7 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/12 border border-sky-500/30 text-sky-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Developer Admin Password
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                Set or change your custom Admin Portal password. Syncs live across all devices as a SHA-256 hash.
              </p>
            </div>
          </div>

          <div className="text-xs font-bold whitespace-nowrap shrink-0">
            {config.isCustomActive ? (
              <span className="text-emerald-600 dark:text-emerald-400">Custom Password Active</span>
            ) : (
              <span className="text-slate-500 dark:text-zinc-400">Default Code Active</span>
            )}
          </div>
        </div>

        {/* Current Status Summary */}
        <div className="rounded-2xl bg-black/[0.03] dark:bg-black/40 border border-black/[0.06] dark:border-zinc-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
              <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-emerald-400 shrink-0" />
              <span>
                {config.isCustomActive
                  ? 'Protected by your custom developer password'
                  : 'Using built-in default Admin Portal passcodes'}
              </span>
            </div>
            <p className="text-[11px] font-medium text-[#5A6275] dark:text-[#9AA3B8]">
              Last updated: {formatUpdatedAt(config.updatedAt)}
              {config.passwordHint ? ` · Hint: ${config.passwordHint}` : ''}
            </p>
          </div>

          {config.isCustomActive && (
            <div className="shrink-0">
              {confirmResetOpen ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isResetting}
                    onClick={handleResetDefault}
                    className="no-liquid px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {isResetting ? 'Resetting...' : 'Confirm Reset'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className="no-liquid px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-200 hover:bg-slate-300 dark:bg-white/[0.09] dark:hover:bg-white/[0.15] text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="no-liquid inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to Default</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Set / Change Password Form */}
        <form onSubmit={handleSaveCustomPassword} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-[#F2F4F8]">
              {config.isCustomActive ? 'Change Custom Password' : 'Set Custom Developer Password'}
            </span>
            <button
              type="button"
              onClick={() => setShowPasswords((prev) => !prev)}
              className="no-liquid inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-emerald-400 cursor-pointer whitespace-nowrap"
            >
              {showPasswords ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Hide</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Show</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="new-admin-pw" className="text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8]">
                  New Custom Password *
                </label>
                {strengthLabel && (
                  <span
                    className={`text-[11px] font-bold ${
                      strengthLabel === 'Strong'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : strengthLabel === 'Good'
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {strengthLabel}
                  </span>
                )}
              </div>
              <input
                id="new-admin-pw"
                type={showPasswords ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value.slice(0, 64));
                  setErrorText(null);
                  setSuccessText(null);
                }}
                autoComplete="new-password"
                placeholder="4–64 chars (letters, digits, symbols)"
                className="w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold bg-white/85 dark:bg-[#0B0F17]/90 border border-slate-200 dark:border-white/15 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="confirm-admin-pw" className="block text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8]">
                Confirm Password *
              </label>
              <input
                id="confirm-admin-pw"
                type={showPasswords ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value.slice(0, 64));
                  setErrorText(null);
                  setSuccessText(null);
                }}
                autoComplete="new-password"
                placeholder="Re-enter your custom password"
                className="w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold bg-white/85 dark:bg-[#0B0F17]/90 border border-slate-200 dark:border-white/15 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="admin-pw-hint" className="block text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8]">
              Optional Password Hint (Do not put the password itself)
            </label>
            <input
              id="admin-pw-hint"
              type="text"
              value={passwordHint}
              onChange={(e) => setPasswordHint(e.target.value.slice(0, 80))}
              placeholder="e.g. Developer team code"
              className="w-full rounded-xl px-3.5 py-2.5 text-sm font-medium bg-white/85 dark:bg-[#0B0F17]/90 border border-slate-200 dark:border-white/15 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400"
            />
          </div>

          {errorText && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300"
            >
              {errorText}
            </div>
          )}

          {successText && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successText}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-[11px] font-medium text-[#5A6275] dark:text-[#9AA3B8]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Stored only as a one-way SHA-256 hash — applies immediately to the Admin Portal lock.</span>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="no-liquid inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-colors shadow-sm"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Save Custom Password</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
