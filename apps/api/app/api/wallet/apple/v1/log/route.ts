// Apple pass web service: Wallet reports problems with our passes here.

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { logs?: unknown } | null;
  if (Array.isArray(body?.logs)) {
    for (const line of body.logs.slice(0, 20)) console.warn("[loyalty] Apple Wallet:", String(line).slice(0, 500));
  }
  return new Response(null, { status: 200 });
}
