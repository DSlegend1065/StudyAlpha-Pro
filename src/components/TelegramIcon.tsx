import React from 'react';

interface TelegramIconProps {
  className?: string;
}

export const TelegramIcon: React.FC<TelegramIconProps> = ({ className = 'w-4 h-4' }) => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Telegram"
    >
      {/* Official Telegram Circular Background */}
      <circle cx="12" cy="12" r="12" fill="#24A1DE" />
      
      {/* Official Telegram White Paper Airplane */}
      <path
        fill="#FFFFFF"
        d="M5.491 11.74L17.061 7.279C17.598 7.085 18.067 7.41 17.893 8.222L15.923 17.503C15.777 18.161 15.386 18.321 14.839 18.011L11.839 15.8L10.392 17.194C10.232 17.354 10.097 17.489 9.787 17.489L10.0 14.436L15.56 9.413C15.802 9.2 15.506 9.08 15.187 9.292L8.316 13.618L5.354 12.694C4.711 12.49 4.697 12.051 5.491 11.74Z"
      />
    </svg>
  );
};
