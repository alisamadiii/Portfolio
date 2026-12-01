// Shared by the server plugin (validator) and the sign-in / sign-up forms.
// One input accepts "Email or phone number"; this decides which one it is.

export type Identifier =
  { kind: "email"; value: string } | { kind: "phone"; e164: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** E.164 for a typed phone number. US numbers may omit the country code. Null when it isn't a phone number. */
export function toE164(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export function parseIdentifier(value: string): Identifier | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) {
    return EMAIL.test(trimmed) ? { kind: "email", value: trimmed } : null;
  }
  // Letters mean it is neither (a half-typed email without "@", a name...).
  if (/[a-z]/i.test(trimmed)) return null;
  const e164 = toE164(trimmed);
  return e164 ? { kind: "phone", e164 } : null;
}

/** "+19042742126" -> "(904) 274-2126"; other countries stay E.164. */
export function formatPhone(e164: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

/** The placeholder email the plugin gives phone-only sign-ups (no inbox behind it). */
export const PHONE_PLACEHOLDER_DOMAIN = "@phone.alisamadii.com";
export const phonePlaceholderEmail = (e164: string) =>
  `${e164.replace(/\D/g, "")}${PHONE_PLACEHOLDER_DOMAIN}`;
export const isPhonePlaceholderEmail = (email: string | null | undefined) =>
  Boolean(email?.toLowerCase().endsWith(PHONE_PLACEHOLDER_DOMAIN));
