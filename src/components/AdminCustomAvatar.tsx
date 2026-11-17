import React from 'react';

export type AdminAvatarVariant = 'scholar' | 'mentor' | 'creator' | 'host';

export const ADMIN_AVATAR_OPTIONS: { id: AdminAvatarVariant; label: string }[] = [
  { id: 'scholar', label: 'Scholar' },
  { id: 'mentor', label: 'Mentor' },
  { id: 'creator', label: 'Creator' },
  { id: 'host', label: 'Host' }
];

interface AdminCustomAvatarProps {
  variant?: AdminAvatarVariant;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Custom vector DP illustrations inspired by expressive emoji silhouettes,
 * reimagined as sleek geometric studio characters (never standard Unicode emojis).
 */
export const AdminCustomAvatar: React.FC<AdminCustomAvatarProps> = ({
  variant = 'scholar',
  size = 'md',
  className = ''
}) => {
  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9'
      : size === 'lg'
      ? 'w-14 h-14'
      : 'w-11 h-11 sm:w-12 sm:h-12';

  const renderArtwork = () => {
    switch (variant) {
      case 'mentor':
        // Inspired by warm friendly wink + glasses expression, rebuilt in layered geometric shapes
        return (
          <svg viewBox="0 0 80 80" fill="none" className="w-full h-full">
            <defs>
              <linearGradient id="bgMentor" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0F2942" />
                <stop offset="100%" stopColor="#081326" />
              </linearGradient>
              <linearGradient id="faceMentor" x1="20" y1="16" x2="60" y2="66" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#0284C7" />
              </linearGradient>
            </defs>
            <rect width="80" height="80" rx="22" fill="url(#bgMentor)" />
            {/* Ambient rim halo */}
            <circle cx="40" cy="40" r="28" fill="#0EA5E9" fillOpacity="0.16" />
            {/* Faceted rounded head */}
            <rect x="20" y="18" width="40" height="44" rx="18" fill="url(#faceMentor)" />
            {/* Visor / brow highlight */}
            <path d="M25 27C30 22 50 22 55 27" stroke="#BAE6FD" strokeWidth="2.5" strokeLinecap="round" strokeOpacity="0.7" />
            {/* Geometric glasses frame */}
            <rect x="24" y="32" width="13" height="10" rx="4" fill="#081326" stroke="#E0F2FE" strokeWidth="1.8" />
            <rect x="43" y="32" width="13" height="10" rx="4" fill="#081326" stroke="#E0F2FE" strokeWidth="1.8" />
            <line x1="37" y1="36.5" x2="43" y2="36.5" stroke="#E0F2FE" strokeWidth="1.8" />
            {/* Expressive eye & wink arc */}
            <circle cx="30.5" cy="37" r="2.2" fill="#38BDF8" />
            <path d="M46.5 37.5C48 35.5 51 35.5 52.5 37.5" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
            {/* Friendly minimal smile */}
            <path d="M33 49C36.5 52.5 43.5 52.5 47 49" stroke="#081326" strokeWidth="2.8" strokeLinecap="round" />
            {/* Minimal collar accent */}
            <path d="M26 68C29 61 51 61 54 68" fill="#0284C7" fillOpacity="0.55" />
          </svg>
        );

      case 'creator':
        // Inspired by bright idea spark + cheerful focus expression in violet/amber geometric style
        return (
          <svg viewBox="0 0 80 80" fill="none" className="w-full h-full">
            <defs>
              <linearGradient id="bgCreator" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#241445" />
                <stop offset="100%" stopColor="#0D081D" />
              </linearGradient>
              <linearGradient id="faceCreator" x1="20" y1="20" x2="60" y2="62" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FBBF24" />
                <stop offset="100%" stopColor="#D97706" />
              </linearGradient>
            </defs>
            <rect width="80" height="80" rx="22" fill="url(#bgCreator)" />
            {/* Idea crest spark above head */}
            <path d="M40 9L42.5 14.5L48 17L42.5 19.5L40 25L37.5 19.5L32 17L37.5 14.5L40 9Z" fill="#FDE68A" />
            {/* Squircle character head */}
            <rect x="21" y="23" width="38" height="39" rx="16" fill="url(#faceCreator)" />
            {/* Twin pill eyes */}
            <rect x="30" y="36" width="5" height="8" rx="2.5" fill="#1E1038" />
            <rect x="45" y="36" width="5" height="8" rx="2.5" fill="#1E1038" />
            {/* Eye glints */}
            <circle cx="31.5" cy="38" r="1.1" fill="#FEF3C7" />
            <circle cx="46.5" cy="38" r="1.1" fill="#FEF3C7" />
            {/* Cheek blocks */}
            <rect x="25" y="45" width="5" height="2.6" rx="1.3" fill="#B45309" fillOpacity="0.45" />
            <rect x="50" y="45" width="5" height="2.6" rx="1.3" fill="#B45309" fillOpacity="0.45" />
            {/* Confident open smile */}
            <path d="M34 49.5C37 53 43 53 46 49.5" stroke="#1E1038" strokeWidth="2.8" strokeLinecap="round" />
          </svg>
        );

      case 'host':
        // Inspired by cool live host + headset expression in emerald/teal slate
        return (
          <svg viewBox="0 0 80 80" fill="none" className="w-full h-full">
            <defs>
              <linearGradient id="bgHost" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0B2E2B" />
                <stop offset="100%" stopColor="#061417" />
              </linearGradient>
              <linearGradient id="faceHost" x1="22" y1="18" x2="58" y2="62" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#34D399" />
                <stop offset="100%" stopColor="#059669" />
              </linearGradient>
            </defs>
            <rect width="80" height="80" rx="22" fill="url(#bgHost)" />
            {/* Studio headset arc */}
            <path d="M18 40C18 25 27 16 40 16C53 16 62 25 62 40" stroke="#A7F3D0" strokeWidth="3.5" strokeLinecap="round" />
            <rect x="13" y="34" width="7" height="14" rx="3.5" fill="#10B981" />
            <rect x="60" y="34" width="7" height="14" rx="3.5" fill="#10B981" />
            {/* Head */}
            <rect x="21" y="21" width="38" height="40" rx="17" fill="url(#faceHost)" />
            {/* Sleek curved eyes */}
            <path d="M29 38C30.5 35.5 34 35.5 35.5 38" stroke="#062822" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M44.5 38C46 35.5 49.5 35.5 51 38" stroke="#062822" strokeWidth="2.6" strokeLinecap="round" />
            {/* Smile + mic boom */}
            <path d="M34 48C37 51 43 51 46 48" stroke="#062822" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M60 44C57 52 50 53 43 53" stroke="#A7F3D0" strokeWidth="2" strokeLinecap="round" />
            <circle cx="42" cy="53" r="2.2" fill="#062822" stroke="#A7F3D0" strokeWidth="1.2" />
          </svg>
        );

      case 'scholar':
      default:
        // Inspired by cool sunglasses + graduation cap silhouette, stylized cleanly
        return (
          <svg viewBox="0 0 80 80" fill="none" className="w-full h-full">
            <defs>
              <linearGradient id="bgScholar" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#132247" />
                <stop offset="100%" stopColor="#070B19" />
              </linearGradient>
              <linearGradient id="faceScholar" x1="20" y1="22" x2="60" y2="64" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#60A5FA" />
                <stop offset="100%" stopColor="#2563EB" />
              </linearGradient>
            </defs>
            <rect width="80" height="80" rx="22" fill="url(#bgScholar)" />
            {/* Minimal cap diamond */}
            <polygon points="40,10 61,18 40,25 19,18" fill="#FACC15" />
            <path d="M56 20V29" stroke="#FACC15" strokeWidth="2" strokeLinecap="round" />
            <circle cx="56" cy="30" r="2" fill="#FDE047" />
            {/* Character head */}
            <rect x="21" y="23" width="38" height="39" rx="17" fill="url(#faceScholar)" />
            {/* Cool tinted visor shades inspired by emoji shades */}
            <path d="M23 34H38V41C38 43.8 35.8 46 33 46H28C25.2 46 23 43.8 23 41V34Z" fill="#070B19" />
            <path d="M42 34H57V41C57 43.8 54.8 46 52 46H47C44.2 46 42 43.8 42 41V34Z" fill="#070B19" />
            <rect x="37.5" y="35.5" width="5" height="2" fill="#070B19" />
            {/* Diagonal lens shine */}
            <path d="M26 36.5L30 43.5" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.85" />
            <path d="M45 36.5L49 43.5" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.85" />
            {/* Calm grin */}
            <path d="M34 52C37.5 54.8 42.5 54.8 46 52" stroke="#070B19" strokeWidth="2.8" strokeLinecap="round" />
          </svg>
        );
    }
  };

  return (
    <div
      className={`${sizeClass} ${className} rounded-2xl overflow-hidden border border-white/15 bg-slate-900/90 shadow-md shrink-0 select-none`}
      aria-label={`Admin profile avatar: ${variant}`}
    >
      {renderArtwork()}
    </div>
  );
};
