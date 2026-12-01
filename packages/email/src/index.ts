import type { ReactElement } from "react";

import { sendEmail } from "./usesend";
import { renderEmail, renderText } from "./utils";

type SendOptions = {
  from?: string;
  replyTo?: string;
  to: string | string[];
  subject: string;
  react: ReactElement;
};

/** Placeholder addresses given to phone-only sign-ups (packages/auth phoneNumber plugin). No inbox behind them. */
const PHONE_ONLY_DOMAIN = "@phone.alisamadii.com";

async function send({ from, replyTo, to, subject, react }: SendOptions) {
  const recipients = (Array.isArray(to) ? to : [to]).filter(
    (address) => !address.toLowerCase().endsWith(PHONE_ONLY_DOMAIN)
  );
  if (recipients.length === 0) return { data: true as const };
  to = recipients;
  const source = from ?? "Ali Samadii <noreply@alisamadii.com>";
  const html = await renderEmail(react);
  const text = await renderText(react);

  try {
    await sendEmail({
      from: source,
      to,
      subject,
      html,
      text,
      replyTo: replyTo ?? "a@alisamadii.com",
    });
  } catch (error) {
    console.error("[email] Send failed:", error);
    return { error: error instanceof Error ? error.message : "Send failed" };
  }
  return { data: true as const };
}

export const email = { send };
