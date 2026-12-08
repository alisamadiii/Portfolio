import { authorizedMember, passResponse, passUpdatedAt } from "@/lib/apple-wallet";

// Apple pass web service: Wallet downloads the newest version of a pass.

export async function GET(req: Request, { params }: { params: Promise<{ passType: string; serial: string }> }) {
  const { passType, serial } = await params;
  const member = await authorizedMember(req, passType, serial);
  if (member instanceof Response) return member;
  const since = req.headers.get("if-modified-since");
  if (since) {
    const updated = await passUpdatedAt(member);
    // HTTP dates have whole seconds.
    if (Math.floor(updated.getTime() / 1000) <= Math.floor(new Date(since).getTime() / 1000)) return new Response(null, { status: 304 });
  }
  try {
    return await passResponse(member);
  } catch (error) {
    console.error("[loyalty] Apple pass build failed", error);
    return new Response(null, { status: 500 });
  }
}
