import React from 'react';

interface GmailLogoProps {
  className?: string;
}

/**
 * Authentic 4-color Google Gmail vector logo
 * Red, Blue, Yellow, Green standard brand colors
 */
export const GmailLogo: React.FC<GmailLogoProps> = ({ className = 'w-5 h-5' }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="Gmail Logo"
  >
    {/* Left blue panel */}
    <path
      d="M2.5 18.5C2.5 19.33 3.17 20 4 20H6.5V9.5L2.5 6.5V18.5Z"
      fill="#4285F4"
    />
    {/* Right green panel */}
    <path
      d="M21.5 18.5C21.5 19.33 20.83 20 20 20H17.5V9.5L21.5 6.5V18.5Z"
      fill="#34A853"
    />
    {/* Left dark-red fold */}
    <path
      d="M6.5 4H4C3.17 4 2.5 4.67 2.5 5.5V6.5L6.5 9.5V4Z"
      fill="#C5221F"
    />
    {/* Right yellow fold */}
    <path
      d="M17.5 4H20C20.83 4 21.5 4.67 21.5 5.5V6.5L17.5 9.5V4Z"
      fill="#FBBC04"
    />
    {/* Top center red envelope chevron */}
    <path
      d="M6.5 9.5L12 13.62L17.5 9.5V4H6.5V9.5Z"
      fill="#EA4335"
    />
  </svg>
);
