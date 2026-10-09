import React, { useState } from 'react';
import { Key, AlertCircle, CheckCircle, X, Send } from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import { useAuth } from '../context/AuthContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface ActivationKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAdModal?: () => void;
}

export const ActivationKeyModal: React.FC<ActivationKeyModalProps> = ({ isOpen, onClose, onOpenAdModal }) => {
  const { redeemActivationKey, soundEnabled, hapticsEnabled, canGenerateKey } = useAuth();
  const [keyInput, setKeyInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;

    setLoading(true);
    setStatusMsg(null);

    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    const res = await redeemActivationKey(keyInput.trim());
    setLoading(false);

    if (res.success) {
      playSound('key', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      setStatusMsg({ type: 'success', text: res.message });
      setKeyInput('');
      setTimeout(() => {
        onClose();
      }, 1200);
    } else {
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      setStatusMsg({ type: 'error', text: res.message });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-2xl p-4">
      <div className="relative w-full max-w-sm rounded-3xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#000000] p-6 shadow-2xl text-slate-900 dark:text-white transition-all">
        
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 rounded-full p-2 text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Simple Header */}
        <div className="text-center mb-5">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-500 dark:text-amber-300 shadow-lg">
            <Key className="w-6 h-6 font-black" />
          </div>
          <h2 className="text-base font-black tracking-wide text-slate-900 dark:text-white uppercase font-sans">
            Enter Key Code
          </h2>
        </div>

        {statusMsg && (
          <div
            className={`mb-4 rounded-2xl p-3 flex items-center gap-2 text-xs font-bold ${
              statusMsg.type === 'success'
                ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300'
            }`}
          >
            {statusMsg.type === 'success' ? (
              <CheckCircle className="w-4 h-4 shrink-0 text-emerald-500 dark:text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 dark:text-rose-400" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Key Code Box Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <div className="relative">
              <input
                type="text"
                required
                autoFocus
                value={keyInput}
                onChange={(e) => {
                  setKeyInput(e.target.value.toUpperCase());
                  if (statusMsg) setStatusMsg(null);
                }}
                placeholder="ENTER KEY CODE HERE..."
                className="w-full rounded-2xl border-2 border-slate-300 dark:border-white/20 bg-slate-50 dark:bg-[#000000] px-4 py-3.5 text-center text-sm font-black font-mono tracking-widest text-amber-600 dark:text-amber-300 placeholder-slate-400 dark:placeholder-slate-600 focus:border-amber-500 focus:outline-hidden uppercase"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !keyInput.trim()}
            className="w-full rounded-2xl bg-amber-500 hover:bg-amber-400 py-3.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-xl transition active:scale-95 disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{loading ? 'Verifying...' : 'Submit Key'}</span>
          </button>
        </form>

        {/* Free 25-Hour Ad Reward Button */}
        {onOpenAdModal && (
          <div className="mt-3">
            <button
              onClick={() => {
                onClose();
                onOpenAdModal();
              }}
              className={`w-full rounded-2xl border py-3 text-xs font-black transition active:scale-95 flex items-center justify-center gap-2 shadow-xs cursor-pointer ${
                canGenerateKey
                  ? 'border-amber-400/50 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-700 dark:text-amber-300'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900/80 hover:bg-slate-200 dark:hover:bg-slate-900 text-slate-600 dark:text-slate-400'
              }`}
            >
              <span>{canGenerateKey ? '🎁 Watch 4-Min Sponsored Ads for 25-Hour Free Key' : '🔒 Key Active (Locked Until Expiry)'}</span>
            </button>
          </div>
        )}

        {/* Exact Contact Replacement Note */}
        <div className="mt-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0a0a0a] p-3.5 space-y-2 text-[11px] font-bold">
          <a
            href="https://wa.me/918018222106?text=Hello%2C%20I%20need%20the%20access%20key%20for%20Study%20Alpha%20Pro"
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-700 dark:text-amber-300 hover:text-amber-800 dark:hover:text-amber-200 flex items-start gap-2 leading-snug transition group"
          >
            <WhatsAppIcon className="w-4 h-4 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
            <span>if you don't have keys ask the owner for the key "8018222106" whatsapp only !</span>
          </a>
          <a
            href="https://t.me/ItsDSlegend1065"
            target="_blank"
            rel="noopener noreferrer"
            className="text-cyan-700 dark:text-cyan-300 hover:text-cyan-800 dark:hover:text-cyan-200 flex items-start gap-2 leading-snug transition group"
          >
            <Send className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
            <span>If you don't have whatsapp ask in telegram :- @ItsDSlegend1065</span>
          </a>
        </div>

      </div>
    </div>
  );
};
