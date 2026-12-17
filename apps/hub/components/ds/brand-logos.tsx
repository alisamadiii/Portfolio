// Third-party brand marks for apps whose logo users recognize (Google Ads,
// Google Analytics). Full color, so they sit on a
// white tile, never a coral one. Our own apps (Leads) keep their lucide icons.

import { useId } from "react";

type LogoProps = { className?: string };

export function GoogleAnalyticsLogo({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#F9AB00"
        d="M15.5 3.75v16.5c0 1.845 1.273 2.874 2.625 2.874 1.25 0 2.625-.875 2.625-2.874V3.875c0-1.692-1.25-2.75-2.625-2.75S15.5 2.292 15.5 3.75z"
      />
      <path
        fill="#E37400"
        d="M8.625 12v8.25c0 1.845 1.273 2.874 2.625 2.874 1.25 0 2.625-.875 2.625-2.874v-8.125c0-1.692-1.25-2.75-2.625-2.75S8.625 10.542 8.625 12z"
      />
      <circle fill="#E37400" cx="4.375" cy="20.5" r="2.625" />
    </svg>
  );
}

export function GoogleLogo({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

// Javably's "review orbit" mark (star, ring, three reply bubbles), copied
// from javably/components/ui/logo.tsx so both apps draw the same shape.
const JAVABLY_STAR = "M60 36l7.2 14.6 16.1 2.4-11.6 11.3 2.7 16L60 72.7l-14.4 7.6 2.7-16-11.6-11.3 16.1-2.4z";

/** Javably's white mark on its brand-gradient tile (yellow to orange): the Javably page and promo cards. */
export function JavablyTile({ className }: LogoProps) {
  // Unique per tile: the page header, the Home promo and the sidebar card can share a page.
  const id = useId();
  return (
    <svg className={className} viewBox="0 0 120 120" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFC531" />
          <stop offset="1" stopColor="#FF7A1A" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="34" fill={`url(#${id})`} />
      <g transform="translate(60 60) scale(0.84) translate(-60 -60)">
        <circle cx="60" cy="60" r="44" fill="none" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="6" />
        <path d={JAVABLY_STAR} fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="7" strokeLinejoin="round" />
        <g fill="#FFFFFF">
          <circle cx="60" cy="16" r="12" />
          <circle cx="98" cy="82" r="12" />
          <circle cx="22" cy="82" r="12" />
        </g>
      </g>
    </svg>
  );
}

export function GoogleAdsLogo({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 0 256 230" aria-hidden>
      <path
        fill="#FBBC04"
        d="M5.888 166.405 90.88 20.9c10.796 6.356 65.236 36.484 74.028 42.213L79.916 208.627c-9.295 12.28-85.804-23.587-74.028-42.231z"
      />
      <path
        fill="#4285F4"
        d="M250.084 166.402 165.092 20.906C153.21 1.132 127.619-6.054 106.6 5.625 85.582 17.304 79.182 42.462 91.064 63.12l84.992 145.513c11.882 19.765 37.473 26.95 58.492 15.272 20.1-11.68 27.418-37.73 15.536-57.486z"
      />
      <ellipse fill="#34A853" cx="42.664" cy="187.924" rx="42.664" ry="41.604" />
    </svg>
  );
}
