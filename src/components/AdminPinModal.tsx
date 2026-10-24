import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useStudy } from '../context/StudyContext';
import { Lock, X, ShieldCheck, KeyRound } from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AdminPinModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { unlockAdminWithPin, soundEnabled, hapticsEnabled } = useStudy();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pin.trim();
    if (!clean) {
      setError('Please enter passcode PIN.');
      playSound('error', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      return;
    }

    setIsVerifying(true);
    setError(null);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const res = await unlockAdminWithPin(clean);
      if (res.success) {
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        setPin('');
        onSuccess();
        onClose();
      } else {
        playSound('error', soundEnabled);
        triggerHaptic('error', hapticsEnabled);
        setError(res.message || 'Invalid passcode! Access Denied.');
        setPin('');
      }
    } catch {
      setError('Failed to verify.');
      playSound('error', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
    } finally {
      setIsVerifying(false);
    }
  };

  const modalContent = (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 animate-fadeIn select-none font-bold"
      style={{ touchAction: 'none' }}
    >
      <div className="relative w-full max-w-sm rounded-2xl border border-white/20 bg-[#070b18] p-6 shadow-2xl space-y-4">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header Icon */}
        <div className="flex flex-col items-center text-center space-y-1.5">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shadow-sm">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-base font-black text-white tracking-tight uppercase">Admin Passcode</h3>
          <p className="text-xs text-slate-400 font-bold">
            Enter PIN to access admin panel
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="rounded-xl bg-rose-500/20 border border-rose-500/30 p-2 text-center text-xs text-rose-300 font-bold">
            {error}
          </div>
        )}

        {/* PIN Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              required
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                if (error) setError(null);
              }}
              placeholder="••••••••••"
              className="w-full rounded-xl border border-white/15 bg-black/60 pl-10 pr-4 py-2.5 text-center text-base font-mono tracking-widest text-white placeholder-slate-600 focus:border-cyan-400 focus:outline-none transition"
            />
          </div>

          <button
            type="submit"
            disabled={isVerifying || !pin}
            className="w-full rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 disabled:opacity-40 cursor-pointer flex items-center justify-center gap-2"
          >
            {isVerifying ? (
              <span>Verifying...</span>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify Access</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
