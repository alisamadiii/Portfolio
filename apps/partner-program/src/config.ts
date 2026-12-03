/**
 * Everything you may need to change in one place.
 * Values in [square brackets] are placeholders: they show up highlighted
 * on the page until you replace them.
 */
export const program = {
  company: 'Ali Samadii LLC',
  payoutRate: 0.2,
  // Stripe's standard US card fee, taken off the first payment before the 20%.
  // Used for "about" figures and the calculator only: real fees vary.
  cardFeeRate: 0.029,
  cardFeeFixed: 0.3,

  // Program terms (the agreement PDF mirrors these: packages/ui/src/pdfs/partner-agreement.tsx).
  payoutDays: '14 days',
  paymentMethod: 'bank transfer (ACH)',
  approvalDays: '2',
  refundPolicy: "If the business is refunded before your payout is sent, no payout is owed. Once it's sent, it's yours to keep.",
  // Must equal PARTNER_AGREEMENT_VERSION in packages/trpc/src/lib/partners-shared.ts.
  agreementVersion: '2026-11.5',

  // Product facts used in examples.
  mainPlanPrice: 699,
  largerPlanPrice: 1199,
  hubMonthly: 25,
};

export const contact = {
  email: 'a@alisamadii.com',
  phone: '(904) 274-2126',
  phoneHref: 'tel:+19042742126',
  address: '566 Kit St, Jacksonville, FL',
  website: 'https://www.alisamadii.com',
  privacy: 'https://alisamadii.com/privacy',
  terms: 'https://alisamadii.com/terms',
};

const HUB = import.meta.env.DEV ? 'http://localhost:3007' : 'https://app.alisamadii.com';

/** Client Hub sign-in / sign-up that returns to `returnTo` (applying requires an account). */
export const hub = {
  url: HUB,
  signIn: (returnTo: string) => `${HUB}/sign-in?redirectUrl=${encodeURIComponent(returnTo)}`,
  signUp: (returnTo: string) => `${HUB}/sign-up?redirectUrl=${encodeURIComponent(returnTo)}`,
  partnerPage: `${HUB}/partner`,
};

export const api = {
  // POST JSON here. Set VITE_API_BASE in .env if your API lives on another domain.
  apply: `${import.meta.env.VITE_API_BASE ?? ''}/api/partners/apply`,
  // The signed-in Client Hub account and whether it already applied.
  me: `${import.meta.env.VITE_API_BASE ?? ''}/api/partners/me`,
  // Better Auth sign-out: clears the Client Hub session cookie.
  signOut: `${import.meta.env.VITE_API_BASE ?? ''}/api/auth/sign-out`,
};
