// Sends the sign-in code by SMS through Telnyx. Env on the api service:
//   TELNYX_API_KEY               Telnyx portal > Auth > API Keys
//   SMS_FROM_NUMBER              our verified toll-free number (E.164)
//   TELNYX_MESSAGING_PROFILE_ID  optional, when the number isn't bound to a profile
// Same { data } | { error } shape as @workspace/email so callers read alike.

const DEFAULT_FROM = "+18335762219";

export async function sendSms({ to, text }: { to: string; text: string }) {
  const apiKey = process.env.TELNYX_API_KEY;
  if (!apiKey) {
    console.error("[sms] TELNYX_API_KEY is not set");
    return { error: "Text messages are not configured" };
  }
  const profile = process.env.TELNYX_MESSAGING_PROFILE_ID;
  try {
    const res = await fetch("https://api.telnyx.com/v2/messages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.SMS_FROM_NUMBER || DEFAULT_FROM,
        to,
        text,
        ...(profile ? { messaging_profile_id: profile } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => null)) as {
      data?: { id: string };
      errors?: { detail?: string; title?: string }[];
    } | null;
    if (!res.ok) {
      const detail = json?.errors?.[0]?.detail || json?.errors?.[0]?.title;
      console.error("[sms] Telnyx error:", res.status, detail);
      return { error: detail || "Could not send the text message" };
    }
    return { data: { id: json?.data?.id ?? "" } };
  } catch (error) {
    console.error("[sms] Send failed:", error);
    return { error: "Could not send the text message" };
  }
}
