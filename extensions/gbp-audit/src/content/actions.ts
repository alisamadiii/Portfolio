import type { Place } from "../lib/google/place";
import { openReport, send } from "../lib/messages";
import { newId, saveAudit, type AuditKind } from "../lib/storage";

export type ActionId = "basic" | "website" | "ai" | "rank" | "review" | "post";

async function start(kind: AuditKind, place: Place, data: unknown = {}) {
  const id = newId();
  await saveAudit({ id, kind, createdAt: Date.now(), sourceUrl: location.href, place, data });
  return id;
}

export async function runAction(action: ActionId, place: Place) {
  switch (action) {
    case "basic":
      return openReport(`/basic/${await start("basic", place)}`);
    case "website":
      return openReport(`/website/${await start("website", place)}`);
    case "ai":
      return openReport(`/ai/${await start("ai", place)}`);
    case "rank":
      return openReport(`/rank/${await start("rank", place)}`);
    case "review": {
      const id = await start("review", place, { status: "collecting", reviews: [] });
      if (!place.placeId || !place.reviewCount) return openReport(`/review/${id}`);
      const url = `https://search.google.com/local/reviews?hl=en-US&placeid=${place.placeId}`;
      return send({ type: "open-job", url, job: { kind: "reviews", auditId: id, expected: place.reviewCount } });
    }
    case "post": {
      const id = await start("post", place, { status: "collecting", posts: [] });
      if (!place.kgId) return openReport(`/post/${id}`);
      const url = `https://www.google.com/search?kgmid=${encodeURIComponent(place.kgId)}&hl=en&uact=5#lpstate=pid:-1`;
      return send({ type: "open-job", url, job: { kind: "posts", auditId: id } });
    }
  }
}
