import React, { useState } from 'react';
import { Skull, KeyRound, Lock, Eye, EyeOff, ShieldAlert, CheckCircle2, X, Maximize2 } from 'lucide-react';
import { verifyAndUnlockMmsKey } from '../utils/mmsSecurity';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { FullScreenImageModal } from './FullScreenImageModal';

interface MmsAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const MmsAccessModal: React.FC<MmsAccessModalProps> = ({
  isOpen,
  onClose,
  onSuccess
}) => {
  const [keyCode, setKeyCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [isFullScreenImgOpen, setIsFullScreenImgOpen] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyCode.trim() || verifying) return;

    setVerifying(true);
    setError(null);

    const result = await verifyAndUnlockMmsKey(keyCode);
    setVerifying(false);

    if (result.success) {
      playSound('correct');
      triggerHaptic('success');
      onSuccess();
      onClose();
    } else {
      playSound('wrong');
      triggerHaptic('error');
      setError(result.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn font-sans">
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-rose-500/30 bg-slate-950 p-6 shadow-2xl shadow-rose-950/50">
        
        {/* Background glow accents */}
        <div className="absolute -top-16 -right-16 w-32 h-32 rounded-full bg-rose-600/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -left-16 w-32 h-32 rounded-full bg-purple-600/20 blur-3xl pointer-events-none" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-full bg-white/5 hover:bg-white/10 transition"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Modal Header & Avatar */}
        <div className="flex flex-col items-center text-center space-y-3 pt-2">
          <div
            onClick={() => setIsFullScreenImgOpen(true)}
            className="relative group cursor-pointer"
            title="Click to View Full Screen Actual Size Profile Picture"
          >
            <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-rose-500/60 shadow-lg shadow-rose-950/80 bg-black group-hover:border-amber-400 transition-all duration-300">
              <img
                src="/Girl.jpg"
                alt="MMS Profile"
                loading="eager"
                decoding="async"
                fetchPriority="high"
                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            </div>
            <div className="absolute -bottom-2 -right-2 p-1.5 rounded-xl bg-rose-600 text-white shadow-md border border-black">
              <Lock className="w-3.5 h-3.5" />
            </div>
            <div className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
              <Maximize2 className="w-5 h-5 text-amber-300" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsFullScreenImgOpen(true)}
            className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1.5 underline cursor-pointer transition"
          >
            <Maximize2 className="w-3 h-3" />
            <span>View Full Screen Profile Image</span>
          </button>

          <div>
            <h2 className="text-xl font-black text-white flex items-center justify-center gap-2 tracking-tight">
              <span>MMS 💀 Access Pass</span>
            </h2>
            <p className="text-xs text-rose-300/80 font-medium mt-1">
              Protected Subject Folder — Video lectures only
            </p>
          </div>
        </div>

        {/* Lock Form */}
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-rose-400" />
              <span>Folder Security Passcode</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={keyCode}
                onChange={(e) => {
                  setKeyCode(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Type MMS Access Key..."
                className="w-full rounded-2xl border border-white/15 bg-black/80 px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:ring-1 focus:ring-rose-500 focus:outline-none pr-10 font-mono"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Error Notice */}
          {error && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2 animate-shake">
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Unlock Submit Button */}
          <button
            type="submit"
            disabled={verifying || !keyCode.trim()}
            className="w-full rounded-2xl bg-gradient-to-r from-rose-600 via-red-600 to-purple-600 py-3.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-rose-900/40 hover:opacity-95 transition active:scale-[0.98] disabled:opacity-40 flex items-center justify-center gap-2"
          >
            <Skull className="w-4 h-4" />
            <span>{verifying ? 'Verifying Key...' : 'Unlock MMS 💀 Folder'}</span>
          </button>
        </form>

        <p className="text-[10px] text-center text-slate-500 mt-4 font-mono">
          🔒 Strict Passcode Security Enabled
        </p>

      </div>

      {/* Full Screen Image Lightbox Modal */}
      <FullScreenImageModal
        isOpen={isFullScreenImgOpen}
        onClose={() => setIsFullScreenImgOpen(false)}
        src="/Girl.jpg"
        title="MMS 💀 Profile Picture — Full Resolution"
      />
    </div>
  );
};
