// Short links (alisamadii.com/<slug>, Admin › Links): the redirect adds
// ?sl=<click id> to pages on this site. Link previews follow the redirect but
// never run scripts, so only a browser that shows the page gets here: strip the
// param, then tell the api, which counts the open and pings Discord for "Notify
// me" links (packages/trpc lib/short-links, api /api/links/open). Single use.
const API = import.meta.env.PUBLIC_FORMS_API ?? (import.meta.env.DEV ? "http://localhost:3000" : "https://api.alisamadii.com");

const PARAM = "sl"; // SHORT_LINK_OPEN_PARAM
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function initShortLinkOpen() {
  const params = new URLSearchParams(location.search);
  const id = params.get(PARAM);
  if (id === null) return;
  params.delete(PARAM);
  const query = params.toString();
  history.replaceState(history.state, "", location.pathname + (query ? `?${query}` : "") + location.hash);
  if (!UUID.test(id)) return;

  // A page opened in a background tab (or prerendered) is not seen yet.
  const send = () => {
    if (document.visibilityState !== "visible") return false;
    try {
      navigator.sendBeacon(`${API}/api/links/open`, new Blob([id], { type: "text/plain" }));
    } catch {}
    return true;
  };
  if (send()) return;
  const onVisible = () => {
    if (send()) document.removeEventListener("visibilitychange", onVisible);
  };
  document.addEventListener("visibilitychange", onVisible);
}
