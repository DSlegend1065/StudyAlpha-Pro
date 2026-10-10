import React, { useState } from 'react';
import { X } from 'lucide-react';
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = passcode.trim();

    if (!clean) {
      setErrorMsg('Please enter passcode.');
      return;
    }

    if (clean !== '8249953796' && clean !== 'ADMIN-SUPER-ACCESS-8249953796' && clean !== '691469') {
      setErrorMsg('Invalid passcode.');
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
    } catch {
      setErrorMsg('Failed to verify.');
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn select-none font-sans">
      <div className="relative w-full max-w-xs rounded-[26px] border border-white/20 bg-[#0c1322]/95 backdrop-blur-2xl p-6 shadow-[0_25px_60px_rgba(0,0,0,0.9),0_0_35px_rgba(0,210,255,0.2)] text-white flex flex-col items-center overflow-hidden animate-motion-blur-modal">
        
        {/* Specular Refraction Top Line */}
        <div className="pointer-events-none absolute -top-px left-8 right-8 h-[1.5px] bg-gradient-to-r from-transparent via-cyan-400/80 to-transparent shadow-[0_0_12px_#00d2ff]" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-3.5 right-3.5 rounded-full p-1.5 text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {errorMsg && (
          <div className="mb-3 w-full rounded-xl bg-rose-500/20 border border-rose-500/30 p-2 text-center text-xs text-rose-300 font-medium">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="w-full space-y-3 mt-1">
          <input
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            autoFocus
            required
            value={passcode}
            onChange={(e) => {
              setPasscode(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder=""
            className="w-full rounded-2xl border border-white/20 bg-black/60 px-4 py-3 text-center text-sm font-mono tracking-widest text-white placeholder-transparent focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/40 focus:outline-none transition"
          />

          <button
            type="submit"
            disabled={verifying || !passcode}
            className="w-full rounded-2xl bg-[#00d2ff] hover:bg-[#2fe0ff] text-slate-950 py-3 text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(0,210,255,0.35)] transition active:scale-95 disabled:opacity-40 cursor-pointer"
          >
            {verifying ? 'Verifying...' : 'Verify It'}
          </button>
        </form>

      </div>
    </div>
  );
};
