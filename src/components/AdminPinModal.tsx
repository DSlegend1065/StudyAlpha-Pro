import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock, X, AlertCircle, Loader2, Shield } from 'lucide-react';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { verifyAdminPortalPassword } from '../services/adminPasswordService';
import { useStudy } from '../context/StudyContext';
import { useMotionBlur } from '../context/MotionBlurContext';

interface AdminPinModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  showToast?: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
  title?: string;
  subtitle?: string;
  verifyOnly?: boolean;
  unlockLabel?: string;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  soundEnabled = true,
  hapticsEnabled = true,
  showToast = () => {},
  title = 'Admin Keycode',
  subtitle = 'Enter admin password to open portal',
  verifyOnly = false,
  unlockLabel = 'Unlock'
}) => {
  const { uiMode } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const isOldUi = uiMode === 'old';
  const isSudharshanUi = uiMode === 'sudharshan';
  const isDarkSurface = isOldUi || isSudharshanUi;

  useModalScrollLock(isOpen);
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setPin('');
    setError(false);
    setErrorMessage('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isLoading, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    setError(false);
    setErrorMessage('');

    try {
      const res = await verifyAdminPortalPassword(pin, {
        storeAdminToken: !verifyOnly
      });
      if (res.success) {
        playSound('success', soundEnabled);
        triggerHaptic('heavy', hapticsEnabled);
        setPin('');
        setError(false);
        onClose();
        onSuccess();
      } else {
        playSound('error', soundEnabled);
        triggerHaptic('heavy', hapticsEnabled);
        setError(true);
        setErrorMessage(res.message || 'Incorrect Admin Password.');
        showToast(res.message || 'Incorrect Admin Password.', 'error');
      }
    } catch {
      playSound('error', soundEnabled);
      triggerHaptic('heavy', hapticsEnabled);
      setError(true);
      setErrorMessage('Verification failed. Please try again.');
      showToast('Verification failed. Please try again.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="admin-pin-modal-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          data-modal-root="true"
          data-ui-mode={uiMode}
          onClick={(e) => {
            if (e.target === e.currentTarget && !isLoading) {
              onClose();
            }
          }}
          className={`fixed inset-0 z-[2147483647] flex items-center justify-center p-4 overflow-hidden overscroll-none ${
            isOldUi
              ? 'old-ui-active dark'
              : isSudharshanUi
              ? 'sudharshan-ui-active dark'
              : 'varom-ui-active'
          }`}
        >
          {/* Full-Viewport Frosted Blur Backdrop */}
          <div
            aria-hidden="true"
            className="premium-keycode-backdrop animate-backdropFade"
            onClick={() => {
              if (!isLoading) onClose();
            }}
          />

          {/* Solid Liquid Glass Admin Keycode Modal Box */}
          <motion.div
            initial={isLowEndDevice ? { opacity: 0, scale: 0.96, y: 10 } : { opacity: 0, scale: 0.94, y: 14, filter: 'blur(14px)' }}
            animate={isLowEndDevice ? { opacity: 1, scale: 1, y: 0 } : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
            exit={isLowEndDevice ? { opacity: 0, scale: 0.97, y: 8 } : { opacity: 0, scale: 0.96, y: 10, filter: 'blur(10px)' }}
            transition={{ duration: isLowEndDevice ? 0.16 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            data-modal-card="true"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-keycode-heading"
            className="premium-keycode-modal w-full max-w-sm rounded-[26px] p-6 relative z-10 select-none"
          >
            <button
              type="button"
              onClick={() => {
                playSound('click', soundEnabled);
                onClose();
              }}
              aria-label="Close Admin Authentication"
              className={`no-liquid absolute top-4 right-4 w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                isDarkSurface
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/15 text-zinc-300 hover:text-white'
                  : 'bg-white/65 hover:bg-white border-white/85 text-slate-500 hover:text-slate-900 shadow-sm'
              }`}
            >
              <X className="w-4 h-4" />
            </button>

            <div
              className={`flex items-center gap-3.5 pb-4 mb-4 border-b ${
                isDarkSurface ? 'border-white/10' : 'border-slate-900/[0.08]'
              }`}
            >
              <div
                className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 shadow-md ${
                  isOldUi
                    ? 'bg-sky-500/15 border-sky-400/35 text-sky-300'
                    : isSudharshanUi
                    ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                    : 'bg-sky-500/12 border-sky-400/35 text-sky-600'
                }`}
              >
                <Shield className="w-5 h-5" />
              </div>
              <div className="min-w-0 pr-6">
                <h2
                  id="admin-keycode-heading"
                  className={`text-base font-extrabold tracking-tight leading-snug ${
                    isDarkSurface ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {title}
                </h2>
                <p
                  className={`text-xs font-medium mt-0.5 ${
                    isDarkSurface ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  {subtitle}
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-keycode-input"
                  className={`block text-[11px] font-bold uppercase tracking-wider ${
                    isDarkSurface ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  Admin Password / Keycode
                </label>
                <div className="relative">
                  <Lock
                    className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${
                      isDarkSurface ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  />
                  <input
                    id="admin-keycode-input"
                    data-bare="true"
                    type="password"
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value);
                      if (error) setError(false);
                    }}
                    placeholder="Enter keycode..."
                    autoFocus
                    disabled={isLoading}
                    className={`w-full rounded-xl pl-10 pr-4 py-3 text-sm font-semibold premium-keycode-input focus:outline-none ${
                      error ? '!border-rose-500 ring-2 ring-rose-500/35 animate-shake' : ''
                    }`}
                  />
                </div>
              </div>

              {error && errorMessage && (
                <div
                  role="alert"
                  className={`rounded-xl border p-2.5 text-center flex items-center justify-center gap-2 text-xs font-bold animate-shake ${
                    isDarkSurface
                      ? 'border-rose-500/40 bg-rose-950/45 text-rose-300'
                      : 'border-rose-300 bg-rose-50/90 text-rose-700'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    playSound('click', soundEnabled);
                    onClose();
                  }}
                  disabled={isLoading}
                  className="no-liquid px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wide premium-keycode-btn-secondary transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className={`no-liquid px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wide transition-all buttery-click-press flex items-center gap-2 cursor-pointer disabled:opacity-60 ${
                    isSudharshanUi
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/25'
                      : 'bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 text-white shadow-lg shadow-sky-500/25'
                  }`}
                >
                  {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{unlockLabel}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};