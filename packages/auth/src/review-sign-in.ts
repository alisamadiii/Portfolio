/**
 * Beta App Review account for the owner app (iOS). Apple's reviewers cannot read
 * our email, so ONE address gets a fixed sign-in code and no email. Both envs must
 * be set (api / Coolify) or the feature is off. Scope the review user to a demo
 * project only; unset or rotate the envs after review.
 */
export type ReviewSignIn = { email: string; code: string };

export function reviewSignIn(env: NodeJS.ProcessEnv = process.env): ReviewSignIn | null {
  const email = env.OWNER_APP_REVIEW_EMAIL?.trim().toLowerCase();
  const code = env.OWNER_APP_REVIEW_CODE?.trim();
  if (!email || !code || !/^\d{6}$/.test(code)) return null;
  return { email, code };
}

/** The fixed code when `email` is the review account signing in, else null. */
export function reviewCodeFor(email: string, type: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (type !== "sign-in") return null;
  const review = reviewSignIn(env);
  return review && review.email === email.trim().toLowerCase() ? review.code : null;
}
