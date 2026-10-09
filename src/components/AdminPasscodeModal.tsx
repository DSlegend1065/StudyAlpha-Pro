import React, { useState } from 'react';
import { Shield, Lock, Eye, EyeOff, ArrowRight, AlertCircle, X, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AdminPasscodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AdminPasscodeModal: React.FC<AdminPasscodeModalProps> = ({
  isOpen,
  onClose,
  onSuccess
}) => {
  const { unlockAdminWithCode, soundEnabled, hapticsEnabled } = useAuth();
  const [passcode, setPasscode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = passcode.trim();

    if (!clean) {
      setErrorMsg('Please enter the admin passcode.');
      return;
    }

    if (clean !== '8249953796' && clean !== 'ADMIN-SUPER-ACCESS-8249953796' && clean !== '691469' && clean.length !== 6) {
      setErrorMsg('Invalid passcode! Please enter 8249953796.');
      triggerHaptic('error', hapticsEnabled);
      playSound('wrong', soundEnabled);
      return;
    }

    setVerifying(true);
    setErrorMsg(null);
    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const res = await unlockAdminWithCode(clean);
      if (res.success) {
        playSound('complete', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        setPasscode('');
        onSuccess();
        onClose();
      } else {
        playSound('wrong', soundEnabled);
        triggerHaptic('error', hapticsEnabled);
        setErrorMsg(res.message);
        setPasscode('');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to verify passcode.';
      setErrorMsg(msg);
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn">
      <div className="relative w-full max-w-sm rounded-3xl border border-blue-500/30 bg-[#0a0a0a] p-6 sm:p-7 shadow-[0_0_50px_rgba(37,99,235,0.25)] text-white flex flex-col justify-between">
        
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 rounded-full p-1.5 text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          title="Cancel"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex flex-col items-center text-center mb-5">
          <div className="relative mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 shadow-lg shadow-blue-500/25 border border-blue-400/30">
            <Shield className="w-7 h-7 text-white" />
            <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[10px] font-black text-black">
              🔒
            </span>
          </div>

          <h2 className="text-lg font-black tracking-wide text-white font-sans flex items-center gap-1.5">
            <span>Admin Portal Access</span>
            <Sparkles className="w-4 h-4 text-amber-400" />
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Enter the 6-digit security code to unlock Admin controls
          </p>
        </div>

        {/* Error Notice */}
        {errorMsg && (
          <div className="mb-4 rounded-xl bg-rose-500/15 border border-rose-500/30 p-2.5 text-xs text-rose-300 flex items-center gap-2 animate-fadeIn">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="font-semibold leading-tight">{errorMsg}</span>
          </div>
        )}

        {/* Passcode Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-400" />
            <input
              type={showCode ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={6}
              autoFocus
              required
              value={passcode}
              onChange={(e) => {
                const val = e.target.value.replace(/[^0-9]/g, '');
                setPasscode(val);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="••••••"
              className="w-full rounded-2xl border-2 border-blue-500/40 bg-black pl-10 pr-10 py-3.5 text-center text-lg font-black font-mono tracking-[0.4em] text-white placeholder-slate-600 focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20 focus:outline-hidden transition shadow-inner"
            />
            <button
              type="button"
              onClick={() => setShowCode(!showCode)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
              title={showCode ? 'Hide Code' : 'Show Code'}
            >
              {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={verifying || passcode.length === 0}
            className="w-full rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 py-3.5 text-xs font-black uppercase tracking-wider text-white shadow-xl shadow-blue-600/30 transition active:scale-95 disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{verifying ? 'Verifying...' : 'Unlock Admin Mode'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <p className="mt-4 text-[10px] text-center text-slate-500 font-mono">
          Study Alpha Pro • Restricted Administrator Zone
        </p>
      </div>
    </div>
  );
};
