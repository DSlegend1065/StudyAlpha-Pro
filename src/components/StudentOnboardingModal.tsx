import React, { useState } from 'react';
import { Key, AlertCircle, ArrowRight, Send } from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import { useAuth } from '../context/AuthContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface StudentOnboardingModalProps {
  isOpen: boolean;
  onComplete: () => void;
  onOpenAdModal?: () => void;
}

export const StudentOnboardingModal: React.FC<StudentOnboardingModalProps> = ({ isOpen, onComplete, onOpenAdModal }) => {
  const { redeemActivationKey, soundEnabled, hapticsEnabled, canGenerateKey } = useAuth();

  const [keyCode, setKeyCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyCode.trim()) {
      setErrorMsg('Please enter your key code to continue.');
      return;
    }

    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    setLoading(true);
    setErrorMsg(null);

    const res = await redeemActivationKey(keyCode.trim());
    setLoading(false);

    if (res.success) {
      playSound('key', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      onComplete();
    } else {
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      setErrorMsg(res.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]/95 backdrop-blur-2xl p-4">
      <div className="relative w-full max-w-sm rounded-3xl border border-white/15 bg-[#000000] p-6 shadow-2xl text-white">
        
        {/* Simple Header */}
        <div className="text-center mb-5">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-400/30 text-amber-300 shadow-lg">
            <Key className="w-6 h-6 font-black" />
          </div>
          <h2 className="text-base font-black tracking-wide text-white uppercase font-sans">
            Enter Key Code
          </h2>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span className="font-bold">{errorMsg}</span>
          </div>
        )}

        {/* The Key Code Box */}
        <form onSubmit={handleActivate} className="space-y-4">
          <div>
            <div className="relative">
              <input
                type="text"
                required
                autoFocus
                value={keyCode}
                onChange={(e) => {
                  setKeyCode(e.target.value.toUpperCase());
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="ENTER KEY CODE HERE..."
                className="w-full rounded-2xl border-2 border-white/20 bg-[#000000] px-4 py-3.5 text-center text-sm font-black font-mono tracking-widest text-amber-300 placeholder-slate-600 focus:border-amber-400 focus:outline-none uppercase"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !keyCode.trim()}
            className="w-full rounded-2xl bg-amber-500 hover:bg-amber-400 py-3.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-xl transition active:scale-95 disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{loading ? 'Verifying...' : 'Submit Key'}</span>
            <ArrowRight className="w-4 h-4 font-black" />
          </button>
        </form>

        {/* Free 25-Hour Ad Reward Button */}
        {onOpenAdModal && (
          <div className="mt-3">
            <button
              onClick={onOpenAdModal}
              className={`w-full rounded-2xl border py-3 text-xs font-black transition active:scale-95 flex items-center justify-center gap-2 shadow-xs cursor-pointer ${
                canGenerateKey
                  ? 'border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300'
                  : 'border-slate-700 bg-slate-900/80 hover:bg-slate-900 text-slate-400'
              }`}
            >
              <span>{canGenerateKey ? '🎁 Watch 4-Min Sponsored Ads for 25-Hour Free Key' : '🔒 Key Active (Locked Until Expiry)'}</span>
            </button>
          </div>
        )}

        {/* Exact Contact Replacement Note */}
        <div className="mt-4 rounded-2xl border border-white/10 bg-[#0a0a0a] p-3.5 space-y-2 text-[11px] font-bold">
          <a
            href="https://wa.me/918018222106?text=Hello%2C%20I%20need%20the%20access%20key%20for%20Study%20Alpha%20Pro"
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-300 hover:text-amber-200 flex items-start gap-2 leading-snug transition group"
          >
            <WhatsAppIcon className="w-4 h-4 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
            <span>if you don't have keys ask the owner for the key "8018222106" whatsapp only !</span>
          </a>
          <a
            href="https://t.me/ItsDSlegend1065"
            target="_blank"
            rel="noopener noreferrer"
            className="text-cyan-300 hover:text-cyan-200 flex items-start gap-2 leading-snug transition group"
          >
            <Send className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
            <span>If you don't have whatsapp ask in telegram :- @ItsDSlegend1065</span>
          </a>
        </div>

      </div>
    </div>
  );
};
