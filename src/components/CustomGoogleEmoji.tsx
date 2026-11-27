import React from 'react';

interface CustomGoogleEmojiProps {
  id: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export const CustomGoogleEmoji: React.FC<CustomGoogleEmojiProps> = ({
  id,
  size = 'md',
  className = ''
}) => {
  const sizeMap = {
    sm: 'w-6 h-6',
    md: 'w-8 h-8 sm:w-9 sm:h-9',
    lg: 'w-10 h-10 sm:w-11 sm:h-11',
    xl: 'w-12 h-12 sm:w-14 sm:h-14'
  };

  const currentSizeClass = sizeMap[size] || sizeMap.md;

  switch (id) {
    case 'module':
      // 📚 Google-style Stacked Textbooks (Blue & Yellow Books with white page edges)
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          <defs>
            <linearGradient id="book1" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4285F4" />
              <stop offset="100%" stopColor="#1967D2" />
            </linearGradient>
            <linearGradient id="book2" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FBBC04" />
              <stop offset="100%" stopColor="#F29900" />
            </linearGradient>
            <linearGradient id="bookmark" x1="0" y1="0" x2="0" y2="20" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#EA4335" />
              <stop offset="100%" stopColor="#C5221F" />
            </linearGradient>
          </defs>
          {/* Bottom Book (Yellow) */}
          <rect x="8" y="34" width="48" height="20" rx="4" fill="url(#book2)" />
          <rect x="14" y="38" width="40" height="12" rx="2" fill="#FFFFFF" opacity="0.95" />
          <path d="M16 42H50" stroke="#E8EAED" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 46H44" stroke="#E8EAED" strokeWidth="2" strokeLinecap="round" />
          {/* Top Book (Blue) */}
          <rect x="6" y="12" width="48" height="20" rx="4" fill="url(#book1)" transform="rotate(-6 30 22)" />
          <rect x="12" y="16" width="40" height="12" rx="2" fill="#FFFFFF" transform="rotate(-6 30 22)" />
          {/* Red Ribbon Bookmark */}
          <path d="M22 12V28L27 24L32 28V12H22Z" fill="url(#bookmark)" />
        </svg>
      );

    case 'notes':
      // 📝 Google-style Yellow Lined Notepad & Red Pencil
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          <defs>
            <linearGradient id="padGrad" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="100%" stopColor="#FACC15" />
            </linearGradient>
            <linearGradient id="pencilGrad" x1="0" y1="0" x2="30" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#EA4335" />
              <stop offset="100%" stopColor="#B31412" />
            </linearGradient>
          </defs>
          {/* Notepad Body */}
          <rect x="10" y="8" width="40" height="50" rx="6" fill="url(#padGrad)" stroke="#EAB308" strokeWidth="2" />
          <rect x="10" y="8" width="40" height="10" rx="4" fill="#334155" />
          {/* Paper Lines */}
          <line x1="18" y1="26" x2="42" y2="26" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <line x1="18" y1="34" x2="42" y2="34" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <line x1="18" y1="42" x2="36" y2="42" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          {/* Red Pencil */}
          <path d="M44 14L54 24L30 48L20 50L22 40L44 14Z" fill="url(#pencilGrad)" />
          <polygon points="20,50 22,40 30,48" fill="#FDE047" />
          <polygon points="20,50 23,45 25,47" fill="#1E293B" />
        </svg>
      );

    case 'dpp':
      // 🎯 Google-style Target Bullseye & Dart
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          {/* Outer Ring */}
          <circle cx="32" cy="32" r="28" fill="#EA4335" />
          {/* Middle Ring */}
          <circle cx="32" cy="32" r="20" fill="#FFFFFF" />
          {/* Inner Ring */}
          <circle cx="32" cy="32" r="13" fill="#4285F4" />
          {/* Center Target */}
          <circle cx="32" cy="32" r="6" fill="#FBBC04" />
          {/* Dart Shaft */}
          <path d="M46 18L32 32" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
          <polygon points="46,18 54,10 52,20" fill="#34A853" />
          <polygon points="46,18 54,10 44,12" fill="#34A853" />
        </svg>
      );

    case 'test':
      // 🏆 Google-style Golden Trophy Cup with Star
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          <defs>
            <linearGradient id="gold" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE066" />
              <stop offset="50%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          </defs>
          {/* Trophy Handles */}
          <path d="M12 18C8 18 6 26 12 32C18 38 22 34 22 34" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" fill="none" />
          <path d="M52 18C56 18 58 26 52 32C46 38 42 34 42 34" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" fill="none" />
          {/* Main Cup Body */}
          <path d="M16 10H48V28C48 38 40 44 32 44C24 44 16 38 16 28V10Z" fill="url(#gold)" />
          {/* Stem & Base */}
          <rect x="28" y="44" width="8" height="8" fill="#D97706" />
          <rect x="20" y="52" width="24" height="6" rx="2" fill="#78350F" />
          {/* Star Emblem */}
          <path d="M32 18L34.5 23L40 23.8L36 27.7L37 33L32 30.3L27 33L28 27.7L24 23.8L29.5 23L32 18Z" fill="#FFFFFF" />
        </svg>
      );

    case 'lecture':
      // 🎬 Google-style Cinema Clapboard with Video Play Button
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          <defs>
            <linearGradient id="clap" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#6D28D9" />
            </linearGradient>
          </defs>
          {/* Base Clapboard */}
          <rect x="8" y="22" width="48" height="34" rx="6" fill="url(#clap)" />
          {/* Top Stripes Bar */}
          <rect x="8" y="10" width="48" height="10" rx="3" fill="#1E293B" />
          <path d="M14 10L22 20M26 10L34 20M38 10L46 20" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
          {/* Play Triangle */}
          <polygon points="28,30 42,39 28,48" fill="#38BDF8" />
        </svg>
      );

    case 'photos':
      // 🖼️ Google-style Sun & Mountain Photo Frame
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          <rect x="8" y="10" width="48" height="44" rx="6" fill="#38BDF8" stroke="#0284C7" strokeWidth="2" />
          <circle cx="22" cy="24" r="6" fill="#FACC15" />
          <polygon points="8,54 26,30 40,46 48,36 56,54" fill="#16A34A" />
          <polygon points="22,54 36,36 56,54" fill="#22C55E" opacity="0.8" />
        </svg>
      );

    case 'acp':
      // ⚡ Google-style Glowing Lightning Bolt
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          <defs>
            <linearGradient id="bolt" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="100%" stopColor="#EAB308" />
            </linearGradient>
          </defs>
          <path
            d="M36 6L14 34H32L28 58L50 30H32L36 6Z"
            fill="url(#bolt)"
            stroke="#CA8A04"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'qna':
      // 💡 Google-style Light Bulb
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          <path
            d="M32 8C20.954 8 12 16.954 12 28C12 35.1 15.7 41.3 21.3 44.8L23 50H41L42.7 44.8C48.3 41.3 52 35.1 52 28C52 16.954 43.046 8 32 8Z"
            fill="#FACC15"
          />
          <rect x="23" y="52" width="18" height="4" rx="1" fill="#94A3B8" />
          <rect x="25" y="58" width="14" height="3" rx="1.5" fill="#64748B" />
          <path d="M28 28C28 25.8 29.8 24 32 24" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );

    case 'sample_papers':
      // 📜 Google-style Exam Paper with Green A+ Badge
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          <rect x="12" y="8" width="40" height="48" rx="5" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="2" />
          <line x1="20" y1="18" x2="44" y2="18" stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="20" y1="26" x2="44" y2="26" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <line x1="20" y1="34" x2="36" y2="34" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <circle cx="42" cy="42" r="10" fill="#22C55E" />
          <text x="36" y="46" fill="#FFFFFF" fontSize="11" fontWeight="900" fontFamily="sans-serif">A+</text>
        </svg>
      );

    case 'corn':
      // 🍿 Google-style Popcorn Bucket
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          {/* Popcorn Kernels */}
          <circle cx="24" cy="18" r="8" fill="#FDE047" />
          <circle cx="32" cy="14" r="9" fill="#FEF08A" />
          <circle cx="40" cy="18" r="8" fill="#FDE047" />
          {/* Bucket Base */}
          <polygon points="16,24 20,58 44,58 48,24" fill="#EA4335" />
          <polygon points="22,24 24,58 30,58 28,24" fill="#FFFFFF" />
          <polygon points="36,24 34,58 40,58 42,24" fill="#FFFFFF" />
        </svg>
      );

    case 'leaks':
      // 🔥 Google-style Burning Flame
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          <path
            d="M32 6C32 6 20 22 20 36C20 45.9 25.4 54 32 58C38.6 54 44 45.9 44 36C44 22 32 6 32 6Z"
            fill="#EA4335"
          />
          <path
            d="M32 20C32 20 25 30 25 38C25 43.5 28 48 32 50C36 48 39 43.5 39 38C39 30 32 20 32 20Z"
            fill="#FBBC04"
          />
        </svg>
      );

    case 'pdf':
      // 📄 Premium Liquid Glass PDF Document Emblem (frosted crystalline sheet + luminous ruby PDF glass pill)
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="PDF Document"
          className={`${currentSizeClass} ${className} select-none`}
        >
          <defs>
            <linearGradient id="pdfGlassBody" x1="10" y1="5" x2="54" y2="59" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
              <stop offset="48%" stopColor="#E6F4FF" stopOpacity="0.82" />
              <stop offset="100%" stopColor="#BAE6FD" stopOpacity="0.68" />
            </linearGradient>
            <linearGradient id="pdfGlassRim" x1="8" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.98" />
              <stop offset="45%" stopColor="#7DD3FC" stopOpacity="0.78" />
              <stop offset="100%" stopColor="#FDA4AF" stopOpacity="0.72" />
            </linearGradient>
            <linearGradient id="pdfGlassSheen" x1="10" y1="6" x2="42" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.82" />
              <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="pdfGlassFold" x1="38" y1="6" x2="53" y2="21" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0.62" />
            </linearGradient>
            <linearGradient id="pdfGlassBadge" x1="6" y1="29" x2="56" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FB7185" stopOpacity="0.96" />
              <stop offset="50%" stopColor="#F43F5E" stopOpacity="0.94" />
              <stop offset="100%" stopColor="#E11D48" stopOpacity="0.98" />
            </linearGradient>
            <linearGradient id="pdfBadgeSpecular" x1="8" y1="30" x2="8" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="pdfBottomAura" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
            </radialGradient>
          </defs>
          {/* Soft Refractive Aura Underneath */}
          <ellipse cx="32" cy="57" rx="20" ry="4.5" fill="url(#pdfBottomAura)" />
          {/* Frosted Liquid Glass Document Sheet */}
          <path
            d="M15 6H38.5L53 20.5V51.5C53 55.0899 50.0899 58 46.5 58H15C11.4101 58 8.5 55.0899 8.5 51.5V12.5C8.5 8.91015 11.4101 6 15 6Z"
            fill="url(#pdfGlassBody)"
            stroke="url(#pdfGlassRim)"
            strokeWidth="2"
          />
          {/* Top-Left Diagonal Liquid Specular Reflection */}
          <path
            d="M15 7.5H37.2L10 34.7V12.5C10 9.73858 12.2386 7.5 15 7.5Z"
            fill="url(#pdfGlassSheen)"
          />
          {/* Inner Frosted Hairline Rim */}
          <path
            d="M15 8.5H37.8L50.5 21.2V51.5C50.5 53.7091 48.7091 55.5 46.5 55.5H15C12.7909 55.5 11 53.7091 11 51.5V12.5C11 10.2909 12.7909 8.5 15 8.5Z"
            stroke="#FFFFFF"
            strokeOpacity="0.58"
            strokeWidth="1"
          />
          {/* Translucent Glass Folded Corner */}
          <path
            d="M38.5 6V15.5C38.5 18.2614 40.7386 20.5 43.5 20.5H53L38.5 6Z"
            fill="url(#pdfGlassFold)"
            stroke="#FFFFFF"
            strokeOpacity="0.85"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* Crisp Frosted Content Bars */}
          <rect x="16" y="14.5" width="16" height="2.8" rx="1.4" fill="#38BDF8" fillOpacity="0.55" />
          <rect x="16" y="21" width="26" height="2.8" rx="1.4" fill="#64748B" fillOpacity="0.34" />
          <rect x="16" y="50.5" width="28" height="2.5" rx="1.25" fill="#64748B" fillOpacity="0.28" />
          {/* Luminous Liquid Glass Ruby-Crimson "PDF" Pill */}
          <rect
            x="5.5"
            y="28.5"
            width="50"
            height="18"
            rx="9"
            fill="url(#pdfGlassBadge)"
            stroke="#FFFFFF"
            strokeOpacity="0.72"
            strokeWidth="1.2"
          />
          {/* Glossy Liquid Glass Specular Strip on Pill */}
          <rect x="8.5" y="30" width="44" height="6.5" rx="3.25" fill="url(#pdfBadgeSpecular)" />
          <text
            x="30.5"
            y="41.4"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="11.5"
            fontWeight="900"
            letterSpacing="1.1"
            fontFamily="'Outfit', 'Plus Jakarta Sans', system-ui, sans-serif"
          >
            PDF
          </text>
        </svg>
      );

    default:
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`${currentSizeClass} ${className} filter drop-shadow-md select-none`}
        >
          <rect x="12" y="10" width="40" height="44" rx="5" fill="#3B82F6" />
          <line x1="20" y1="20" x2="44" y2="20" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="20" y1="28" x2="44" y2="28" stroke="#E0E7FF" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
  }
};
