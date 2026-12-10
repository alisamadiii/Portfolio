// Third-party brand marks for apps whose logo users recognize (Google Ads,
// Google Analytics, Resend). Full color, so they sit on a
// white tile, never a coral one. Our own apps (Leads) keep their lucide icons.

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

/** Javably's mark in one colour (currentColor): the sidebar's Javably row. */
export function JavablyLogo({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 0 120 120" aria-hidden>
      <circle cx="60" cy="60" r="44" fill="none" stroke="currentColor" strokeOpacity="0.6" strokeWidth="6" />
      <path d={JAVABLY_STAR} fill="currentColor" stroke="currentColor" strokeWidth="7" strokeLinejoin="round" />
      <g fill="currentColor">
        <circle cx="60" cy="16" r="12" />
        <circle cx="98" cy="82" r="12" />
        <circle cx="22" cy="82" r="12" />
      </g>
    </svg>
  );
}

/** Javably's white mark on its brand-gradient tile (yellow to orange): the Javably page header. */
export function JavablyTile({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 0 120 120" aria-hidden>
      <defs>
        <linearGradient id="javably-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFC531" />
          <stop offset="1" stopColor="#FF7A1A" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="34" fill="url(#javably-tile)" />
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

export function ResendLogo({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 0 256 256" aria-hidden>
      <path
        fill="currentColor"
        d="M156.575 0c49.582 0 79.07 29.488 79.07 68.632 0 39.144-29.488 68.632-79.07 68.632h-25.052L256 256h-87.943l-94.728-90.03c-6.784-6.264-9.916-13.57-9.916-19.833 0-8.873 6.263-16.701 18.267-20.094l48.8-13.048c18.527-4.958 31.314-19.31 31.314-38.1 0-22.964-18.789-36.274-42.014-36.274H0V0h156.575z"
      />
    </svg>
  );
}

export function WixLogo({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 7 24 10" aria-hidden>
      <path
        fill="#0C6EFC"
        d="m0 7.354 2.113 9.292h.801a1.54 1.54 0 0 0 1.506-1.218l1.351-6.34a.171.171 0 0 1 .167-.137c.08 0 .15.058.167.137l1.352 6.34a1.54 1.54 0 0 0 1.506 1.218h.805l2.113-9.292h-.565c-.62 0-1.159.43-1.296 1.035l-1.26 5.545-1.106-5.176a1.76 1.76 0 0 0-2.19-1.324c-.639.176-1.113.716-1.251 1.365l-1.094 5.127-1.26-5.537A1.33 1.33 0 0 0 .563 7.354H0zm13.992 0a.951.951 0 0 0-.951.95v8.342h.635a.952.952 0 0 0 .951-.95V7.353h-.635zm1.778 0 3.158 4.66-3.14 4.632h1.325c.368 0 .712-.181.918-.486l1.756-2.59a.12.12 0 0 1 .197 0l1.754 2.59c.206.305.55.486.918.486h1.326l-3.14-4.632L24 7.354h-1.326c-.368 0-.712.181-.918.486l-1.772 2.617a.12.12 0 0 1-.197 0L18.014 7.84a1.108 1.108 0 0 0-.918-.486H15.77z"
      />
    </svg>
  );
}

export function UberEatsLogo({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="4" fill="#000000" />
      <text
        x="12"
        y="11.2"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="ui-sans-serif, system-ui, -apple-system, Helvetica, Arial, sans-serif"
        fontSize="7.2"
        fontWeight="700"
        letterSpacing="-0.2"
      >
        Uber
      </text>
      <text
        x="12"
        y="18.6"
        textAnchor="middle"
        fill="#06C167"
        fontFamily="ui-sans-serif, system-ui, -apple-system, Helvetica, Arial, sans-serif"
        fontSize="7.2"
        fontWeight="700"
        letterSpacing="-0.2"
      >
        Eats
      </text>
    </svg>
  );
}

/** DoorDash: red tile, white "D" with the arrow cut (drawn, not the trademark file). */
export function DoorDashLogo({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="4" fill="#FF3008" />
      <path
        d="M5 8.4h7.6a3.6 3.6 0 0 1 0 7.2H9.2"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M5 15.6h4.2" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

/** Grubhub orange tile with a drawn "G" (not the trademark file). */
export function GrubhubLogo({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="4" fill="#FF8000" />
      <path
        d="M16.4 8.6a5 5 0 1 0 1.1 3.9h-4.6"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Shopify green tile with a drawn white shopping bag (not the trademark file). */
export function ShopifyLogo({ className }: LogoProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="4" fill="#95BF47" />
      <path d="M6.2 8.6h11.6l-.9 10.4H7.1z" fill="#FFFFFF" />
      <path d="M9.4 9.4V7.6a2.6 2.6 0 0 1 5.2 0v1.8" fill="none" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M13.6 12.1c-.4-.3-.9-.4-1.4-.4-.8 0-1.4.4-1.4 1s.5.8 1.2 1c.8.2 1.4.5 1.4 1.2 0 .7-.7 1.1-1.5 1.1-.6 0-1.1-.2-1.5-.5"
        fill="none"
        stroke="#5E8E3E"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}
