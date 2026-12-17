import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock, ShieldCheck, X, AlertCircle, Loader2 } from 'lucide-react';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { verifyAdminPortalPassword } from '../services/adminPasswordService';

interface AdminPinModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  showToast?: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  soundEnabled = true,
  hapticsEnabled = true,
  showToast = () => {}
}) => {
  useModalScrollLock(isOpen);
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    setError(false);
    setErrorMessage('');

    try {
      const res = await verifyAdminPortalPassword(pin);
      if (res.success) {
        playSound('success', soundEnabled);
        triggerHaptic('heavy', hapticsEnabled);
        showToast('Welcome to Admin Portal!', 'success');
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

  return createPortal(
    <div className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4">
      {/* Background Blur Veil Backdrop */}
      <div className="premium-keycode-backdrop animate-backdropFade" onClick={onClose} />

      {/* Modal Card Box */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 12 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="premium-keycode-modal w-full max-w-sm rounded-[24px] p-6 shadow-2xl relative z-10"
      >
        <button
          onClick={() => {
            playSound('click', soundEnabled);
            onClose();
          }}
          className="absolute top-4 right-4 p-2 rounded-xl text-zinc-400 hover:text-white bg-black/20 hover:bg-black/30 transition-all"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/12 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-md">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">Admin Authentication</h2>
            <p className="text-xs text-zinc-400 font-medium">Enter admin password to open portal.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Admin Password / PIN
            </label>
            <input
              type="password"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                if (error) setError(false);
              }}
              placeholder="Enter password..."
              autoFocus
              disabled={isLoading}
              className={`w-full rounded-xl px-4 py-3 text-sm font-semibold premium-keycode-input focus:outline-none ${
                error ? 'border-rose-500 ring-1 ring-rose-500 animate-shake' : ''
              }`}
            />
          </div>

          {error && errorMessage && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-2.5 text-center flex items-center justify-center gap-2 text-rose-300 text-xs font-bold animate-shake">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                playSound('click', soundEnabled);
                onClose();
              }}
              disabled={isLoading}
              className="px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wide premium-keycode-btn-secondary transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wide bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/25 transition-all buttery-click-press flex items-center gap-2"
            >
              {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Unlock</span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>,
    document.body
  );
};