import { NextResponse } from "next/server";

import { openCheckoutLink } from "@workspace/trpc/lib/ai-chat/stores/checkout-link";

// GET /api/widget/checkout/<token>: the Checkout button of a Wix store chat.
// Builds a fresh Wix hosted-checkout URL for the visitor's cart on every click
// (the hosted URL itself expires in minutes) and redirects there. A plain
// navigation, no CORS. No route segment config: with `cacheComponents` the
// handler is dynamic on its own (it reads params and the DB), and
// `dynamic = "force-dynamic"` fails the build.

const expired = () =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Checkout link expired</title>` +
      `<body style="font:16px/1.5 -apple-system,system-ui,sans-serif;color:#111;max-width:420px;margin:15vh auto;padding:0 20px"><h1 style="font-size:20px">This checkout link has expired</h1>` +
      `<p>Go back to the chat and ask for the checkout again, and a fresh link will be ready in a second.</p></body>`,
    { status: 410, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = await openCheckoutLink(token);
  if (!url) return expired();
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}
