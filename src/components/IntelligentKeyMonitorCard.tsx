import React, { useState } from 'react';
import {
  Key,
  Clock,
  ShieldCheck,
  Zap,
  Crown,
  Eye,
  EyeOff,
  Copy,
  Check,
  AlertTriangle,
  Tv,
  Sparkles
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface IntelligentKeyMonitorCardProps {
  onOpenAdModal?: () => void;
  onOpenKeyModal?: () => void;
  className?: string;
}

export const IntelligentKeyMonitorCard: React.FC<IntelligentKeyMonitorCardProps> = ({
  onOpenAdModal,
  onOpenKeyModal,
  className = ''
}) => {
  const { profile, remainingMs, isAdmin, canGenerateKey } = useAuth();
  const { showToast } = useToast();
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState(false);

  const rawKey = profile?.licenseKey || '';
  const tier = profile?.tier || 'free';
  const storedKeyType = profile?.keyType;

  // Intelligent Key Type Classification
  let keyType: '69hrs' | '28days' | 'vip' | 'admin' = '28days';

  if (isAdmin || tier === 'admin') {
    keyType = 'admin';
  } else if (
    storedKeyType === '69hrs' ||
    /^(FREE69|REWARD69|FREE25|REWARD25)-/i.test(rawKey) ||
    (profile?.expiresAt && profile?.activatedAt && (new Date(profile.expiresAt).getTime() - new Date(profile.activatedAt).getTime()) <= 72 * 3600 * 1000)
  ) {
    keyType = '69hrs';
  } else if (
    storedKeyType === 'vip' ||
    tier === 'vip' ||
    /^VIP-/i.test(rawKey)
  ) {
    keyType = 'vip';
  } else {
    keyType = '28days';
  }

  // Format live countdown time
  const formatCountdown = (ms: number) => {
    if (ms === Infinity || keyType === 'admin') {
      return { days: '∞', hours: '∞', mins: '∞', secs: '∞', formatted: 'UNLIMITED ACCESS' };
    }
    if (ms <= 0) {
      return { days: '00', hours: '00', mins: '00', secs: '00', formatted: 'KEY EXPIRED' };
    }

    const totalSecs = Math.floor(ms / 1000);
    const days = Math.floor(totalSecs / (3600 * 24));
    const hours = Math.floor((totalSecs % (3600 * 24)) / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;

    const pad = (n: number) => n.toString().padStart(2, '0');

    if (days > 0) {
      return {
        days: pad(days),
        hours: pad(hours),
        mins: pad(mins),
        secs: pad(secs),
        formatted: `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`
      };
    }

    return {
      days: '00',
      hours: pad(hours),
      mins: pad(mins),
      secs: pad(secs),
      formatted: `${pad(hours)}:${pad(mins)}:${pad(secs)}`
    };
  };

  const timer = formatCountdown(remainingMs);

  // Key details styling based on key type
  const getKeyConfig = () => {
    switch (keyType) {
      case '69hrs':
        return {
          title: '69-Hour Free Pass Key Used',
          badge: '69HRS AD KEY',
          badgeBg: 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.25)]',
          gradientBg: 'from-amber-950/40 via-slate-950 to-orange-950/30 border-amber-500/30',
          accentText: 'text-amber-400',
          icon: <Zap className="w-5 h-5 text-amber-400 fill-amber-400/20" />,
          description: 'Active 69-Hour Free Access Key generated via ad verification.'
        };
      case '28days':
        return {
          title: '28 Days Normal Key Used',
          badge: '28 DAYS NORMAL KEY',
          badgeBg: 'bg-sky-500/20 text-sky-300 border-sky-500/40 shadow-[0_0_15px_rgba(14,165,233,0.25)]',
          gradientBg: 'from-sky-950/40 via-slate-950 to-blue-950/30 border-sky-500/30',
          accentText: 'text-sky-400',
          icon: <ShieldCheck className="w-5 h-5 text-sky-400" />,
          description: 'Standard 28 Days Normal Access Key active on this device.'
        };
      case 'vip':
        return {
          title: 'VIP Key Used (365 Days Access)',
          badge: 'VIP KEY USED',
          badgeBg: 'bg-violet-500/20 text-violet-300 border-violet-500/40 shadow-[0_0_15px_rgba(139,92,246,0.25)]',
          gradientBg: 'from-violet-950/40 via-slate-950 to-purple-950/30 border-violet-500/30',
          accentText: 'text-violet-400',
          icon: <Crown className="w-5 h-5 text-amber-400" />,
          description: 'VIP Premium Key with 365 Days full unrestricted access.'
        };
      case 'admin':
      default:
        return {
          title: 'Unlimited Admin Access',
          badge: 'SUPER ADMIN KEY',
          badgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.25)]',
          gradientBg: 'from-emerald-950/40 via-slate-950 to-teal-950/30 border-emerald-500/30',
          accentText: 'text-emerald-400',
          icon: <Sparkles className="w-5 h-5 text-emerald-400" />,
          description: 'Administrator privileges with permanent non-expiring access.'
        };
    }
  };

  const config = getKeyConfig();

  const handleCopyKey = () => {
    if (!rawKey) return;
    navigator.clipboard.writeText(rawKey);
    setCopied(true);
    showToast('Key copied to clipboard!', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const maskKey = (key: string) => {
    if (!key) return 'NO KEY ACTIVE';
    if (showKey) return key;
    const parts = key.split('-');
    if (parts.length >= 3) {
      return `${parts[0]}-****-****-${parts[parts.length - 1]}`;
    }
    return key.substring(0, 4) + '****' + key.substring(key.length - 4);
  };

  return (
    <div className={`relative overflow-hidden rounded-3xl border bg-gradient-to-br ${config.gradientBg} p-5 sm:p-6 shadow-2xl backdrop-blur-2xl transition-all duration-300 ${className}`}>
      
      {/* Specular Top Glow */}
      <div className="pointer-events-none absolute -top-px left-10 right-10 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />

      {/* Intelligent Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 border border-white/15 shadow-inner shrink-0">
            {config.icon}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider border ${config.badgeBg}`}>
                <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                {config.badge}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-white mt-0.5">
              {config.title}
            </h3>
          </div>
        </div>

        {/* Live Active Device Status Indicator */}
        <div className="inline-flex items-center gap-2 rounded-xl bg-slate-900/90 border border-emerald-500/30 px-3 py-1.5 text-xs font-bold text-emerald-400 self-start sm:self-center shadow-inner">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span>Device Verified &amp; Active</span>
        </div>
      </div>

      {/* Middle Grid: Active Key & Live Countdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4">
        
        {/* Box 1: Active Key Information */}
        <div className="rounded-2xl bg-black/50 border border-white/10 p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-1">
              <span>Active Hardware Bound Key</span>
              <span className={config.accentText}>{keyType === '69hrs' ? '69 Hours' : keyType === '28days' ? '28 Days' : keyType === 'vip' ? '365 Days' : 'Unlimited'}</span>
            </div>
            <div className="flex items-center gap-2 font-mono font-bold text-sm sm:text-base text-white bg-slate-950 px-3 py-2 rounded-xl border border-white/10 my-1">
              <Key className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="truncate flex-1 tracking-wider">{maskKey(rawKey)}</span>
              
              {rawKey && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="p-1 text-slate-400 hover:text-white transition cursor-pointer"
                    title={showKey ? 'Hide key' : 'Show key'}
                  >
                    {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyKey}
                    className="p-1 text-slate-400 hover:text-white transition cursor-pointer"
                    title="Copy key"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </div>
          </div>

          <p className="text-[11px] text-slate-400 font-medium mt-2 leading-relaxed">
            {config.description}
          </p>
        </div>

        {/* Box 2: Live Reverse Countdown Monitor */}
        <div className="rounded-2xl bg-black/50 border border-white/10 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-1">
            <span className="flex items-center gap-1 text-amber-300">
              <Clock className="w-3.5 h-3.5" />
              <span>Live Time Monitor</span>
            </span>
            <span className="text-[10px] uppercase font-mono text-slate-400">
              {remainingMs <= 0 ? 'EXPIRED' : 'ACTIVE'}
            </span>
          </div>

          {/* Clock Digital Cards */}
          {keyType === 'admin' ? (
            <div className="py-2 text-center text-emerald-400 font-black text-xl tracking-wider font-mono">
              ∞ UNLIMITED ACCESS
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-1.5 my-1 text-center font-mono">
              <div className="bg-slate-950 border border-white/10 rounded-xl p-1.5">
                <span className="block text-lg font-black text-white leading-tight">{timer.days}</span>
                <span className="text-[9px] text-slate-400 uppercase font-bold">DAYS</span>
              </div>
              <div className="bg-slate-950 border border-white/10 rounded-xl p-1.5">
                <span className="block text-lg font-black text-amber-400 leading-tight">{timer.hours}</span>
                <span className="text-[9px] text-slate-400 uppercase font-bold">HOURS</span>
              </div>
              <div className="bg-slate-950 border border-white/10 rounded-xl p-1.5">
                <span className="block text-lg font-black text-amber-400 leading-tight">{timer.mins}</span>
                <span className="text-[9px] text-slate-400 uppercase font-bold">MINS</span>
              </div>
              <div className="bg-slate-950 border border-white/10 rounded-xl p-1.5">
                <span className="block text-lg font-black text-rose-400 leading-tight animate-pulse">{timer.secs}</span>
                <span className="text-[9px] text-slate-400 uppercase font-bold">SECS</span>
              </div>
            </div>
          )}

          {/* Expiration warning note */}
          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mt-1">
            <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
            <span>
              {profile?.expiresAt
                ? `Expires on ${new Date(profile.expiresAt).toLocaleString()}`
                : 'Key automatically locks on expiration.'}
            </span>
          </div>
        </div>
      </div>

      {/* Footer Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
        <div className="text-[11px] text-slate-400 font-medium flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-cyan-400" />
          <span>When key expires, app locks asking for a new 69h, 28-day, or VIP key.</span>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {onOpenAdModal && (
            <button
              type="button"
              onClick={onOpenAdModal}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs shadow-md transition active:scale-95 cursor-pointer"
            >
              <Tv className="w-3.5 h-3.5 fill-current" />
              <span>Get 69h Key (Ad)</span>
            </button>
          )}

          {onOpenKeyModal && (
            <button
              type="button"
              onClick={onOpenKeyModal}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs border border-white/15 transition active:scale-95 cursor-pointer"
            >
              <Key className="w-3.5 h-3.5 text-cyan-400" />
              <span>Redeem Key</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
