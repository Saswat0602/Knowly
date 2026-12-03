import * as React from 'react';

interface KnowlyLogoProps {
  className?: string;
}

/**
 * Geometric Knowly brand mark matching the browser tab icon (app/icon.svg).
 */
export function KnowlyLogo({ className = 'h-7 w-7' }: KnowlyLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="Knowly"
    >
      <defs>
        <linearGradient id="knowlyHdrBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#141926" />
          <stop offset="100%" stopColor="#0A0C12" />
        </linearGradient>
        <linearGradient id="knowlyHdrAccent" x1="18" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#knowlyHdrBg)" />
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="14.5"
        stroke="#FFFFFF"
        strokeOpacity="0.1"
        strokeWidth="1.5"
      />
      <path
        d="M21 17V47M21 33L42 18M28 28L43 47"
        stroke="url(#knowlyHdrAccent)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="21" cy="17" r="3.5" fill="#F4F4F5" />
      <circle cx="42" cy="18" r="3.5" fill="#34D399" />
      <circle cx="43" cy="47" r="3.5" fill="#38BDF8" />
    </svg>
  );
}

