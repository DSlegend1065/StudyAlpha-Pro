import React, { useEffect, useRef, useState } from 'react';
import { Check, Cpu, Globe, Layers, Shield, Sparkles } from 'lucide-react';
import {
  HybridEngineMode,
  getEngineModeDisplayLabel
} from '../utils/hybridVideoRouter';

interface HybridEngineSwitcherProps {
  mode: HybridEngineMode;
  activeEngineLabel: string;
  hasProxyConfigured: boolean;
  onSelectMode: (mode: HybridEngineMode) => void;
  onInteraction?: () => void;
}

const ENGINE_OPTIONS: Array<{
  id: HybridEngineMode;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'auto',
    label: 'Auto Router',
    hint: 'Direct → Proxy → Iframe',
    icon: Sparkles
  },
  {
    id: 'native',
    label: 'Native Engine',
    hint: 'Direct HTML5 / HLS / DASH',
    icon: Cpu
  },
  {
    id: 'proxy',
    label: 'CORS Proxy',
    hint: 'Worker or backend stream',
    icon: Shield
  },
  {
    id: 'iframe',
    label: 'Iframe Mode',
    hint: 'Sandboxed web player',
    icon: Globe
  }
];

export const HybridEngineSwitcher: React.FC<HybridEngineSwitcherProps> = ({
  mode,
  activeEngineLabel,
  hasProxyConfigured,
  onSelectMode,
  onInteraction
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0" data-hud-control="true">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onInteraction?.();
          setOpen((prev) => !prev);
        }}
        aria-label="Switch playback engine"
        aria-expanded={open}
        title="Switch Engine (Native / Proxy / Iframe)"
        className={`no-liquid inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full border text-[11px] font-semibold cursor-pointer transition-all duration-150 ${
          open
            ? 'bg-sky-500/25 border-sky-400/50 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.28)]'
            : 'bg-black/55 hover:bg-black/75 border-white/15 text-white/95 hover:text-white'
        }`}
        style={{
          backdropFilter: 'blur(16px) saturate(140%)',
          WebkitBackdropFilter: 'blur(16px) saturate(140%)'
        }}
      >
        <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span className="hidden sm:inline whitespace-nowrap">
          {mode === 'auto' ? activeEngineLabel : getEngineModeDisplayLabel(mode)}
        </span>
        <span className="sm:hidden whitespace-nowrap">Engine</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Playback engines"
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-10 z-50 w-56 rounded-2xl border border-white/15 bg-[#0a0d14]/88 p-1.5 shadow-[0_18px_40px_rgba(0,0,0,0.75)] animate-in fade-in zoom-in-95 duration-150"
          style={{
            backdropFilter: 'blur(16px) saturate(150%)',
            WebkitBackdropFilter: 'blur(16px) saturate(150%)'
          }}
        >
          <div className="px-2.5 pt-1.5 pb-1 flex items-center justify-between border-b border-white/10 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-white/60">
              Switch Engine
            </span>
            <span className="text-[10px] font-semibold text-sky-400 tabular-nums">
              {activeEngineLabel}
            </span>
          </div>

          {ENGINE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = mode === opt.id;
            const hintText =
              opt.id === 'proxy'
                ? hasProxyConfigured
                  ? 'Cloudflare Worker active'
                  : 'Same-origin backend proxy'
                : opt.hint;

            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onSelectMode(opt.id);
                  setOpen(false);
                }}
                className={`no-liquid w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left cursor-pointer transition-colors ${
                  selected
                    ? 'bg-sky-500/20 text-white border border-sky-400/35'
                    : 'text-white/85 hover:bg-white/10 border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    selected ? 'text-sky-400' : 'text-white/60'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                  <div className="text-[10px] text-white/55 truncate leading-tight mt-0.5">
                    {hintText}
                  </div>
                </div>
                {selected && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
