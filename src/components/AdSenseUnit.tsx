import React, { useEffect, useRef } from 'react';

interface AdSenseUnitProps {
  client?: string;
  slot?: string;
  format?: 'auto' | 'fluid' | 'rectangle' | 'horizontal' | 'vertical';
  responsive?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

declare global {
  interface Window {
    adsbygoogle?: any[];
  }
}

export const AdSenseUnit: React.FC<AdSenseUnitProps> = ({
  client = 'ca-pub-8507188004147251',
  slot,
  format = 'auto',
  responsive = true,
  className = '',
  style = { display: 'block', minHeight: '100px' }
}) => {
  const adRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);

  useEffect(() => {
    if (pushedRef.current) return;
    try {
      if (typeof window !== 'undefined') {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
        pushedRef.current = true;
      }
    } catch (err) {
      console.warn('AdSense unit push note:', err);
    }
  }, []);

  return (
    <div className={`overflow-hidden rounded-2xl bg-slate-950/90 border border-amber-500/30 p-2.5 text-center my-2.5 ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-1.5 px-2">
        <span className="text-[9px] font-black uppercase tracking-wider text-amber-400 bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-500/30">
          Sponsored Google AdSense
        </span>
        <span className="text-[9px] font-mono text-slate-400">
          Pub: {client.slice(0, 14)}...
        </span>
      </div>

      <ins
        ref={adRef}
        className="adsbygoogle"
        style={{ ...style, backgroundColor: 'transparent' }}
        data-ad-client={client}
        {...(slot ? { 'data-ad-slot': slot } : {})}
        data-ad-format={format}
        data-full-width-responsive={responsive ? 'true' : 'false'}
      />

      {/* Backup visual placeholder while AdSense populates live ads */}
      <div className="text-[10px] text-slate-400 italic py-1">
        Key Generation Sponsor Ad Stream Active
      </div>
    </div>
  );
};
