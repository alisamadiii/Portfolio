import "server-only";

import { urls } from "@workspace/ui/lib/company";

import { signReplyLink, verifyReplyLink } from "./reply-link-shared";

// Server side of the signed review-reply link: the secret is the api's
// INTERNAL_API_SECRET (the shared module adds its own purpose prefix).

const secret = () => {
  const s = process.env.INTERNAL_API_SECRET;
  if (!s) throw new Error("INTERNAL_API_SECRET is not set");
  return s;
};

/** https://app.alisamadii.com/r/<token> for one queued reply. */
export const replyLinkUrl = (replyId: string, projectId: string) =>
  `${urls.cms.replace(/\/$/, "")}/r/${signReplyLink({ replyId, projectId }, secret())}`;

export const readReplyLink = (token: string) => verifyReplyLink(token, secret());
