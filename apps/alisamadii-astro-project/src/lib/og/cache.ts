// In-memory cache for on-demand share images: one render per key and version, concurrent requests share it.
// A failed render is dropped so the next request tries again.
export const imageCache = () => {
  const entries = new Map<string, { version: string; jpg: Promise<Buffer> }>();
  return (key: string, version: string, render: () => Promise<Buffer>) => {
    const hit = entries.get(key);
    if (hit && hit.version === version) return hit.jpg;
    const jpg = render();
    entries.set(key, { version, jpg });
    jpg.catch(() => entries.get(key)?.jpg === jpg && entries.delete(key));
    return jpg;
  };
};

export const jpegResponse = (jpg: Buffer) =>
  new Response(new Uint8Array(jpg), {
    headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=3600, stale-while-revalidate=86400" },
  });
