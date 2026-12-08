import { featureIdFromUrl } from "../lib/google/fetch-place";
import { ListingBar } from "./listing-bar";
import { LocalScanButton } from "./local-scan-button";
import { mapsCards, runMapsLocalScan } from "./local-scan";
import { findHost, mount, unmount, type Mounted } from "./mount";


let placeMount: Mounted | null = null;

/** Search results: one bar per result card (sponsored ones too). */
function scanCards() {
  for (const card of mapsCards()) {
    if (findHost(card, "listing")) continue;
    const a = card.querySelector<HTMLAnchorElement>('a[href*="/maps/place/"]');
    if (!a) continue;
    // Last child of the card, full width under the text + photo (like theirs).
    mount(card, "beforeend", "listing", a.href, <ListingBar url={a.href} compact />, "padding:0 16px 12px 24px;");
  }
}

/** "Results" header + the map's chip toolbar get a Local scan button. */
function scanLocalScanButtons() {
  const feed = document.querySelector('[role="feed"]');
  if (!feed) return;
  const header = [...document.querySelectorAll("h1.fontTitleLarge")].find((h) => !h.closest('[role="article"]'));
  if (header?.parentElement && !findHost(header.parentElement, "scan-header")) {
    mount(header, "afterend", "scan-header", "h", <LocalScanButton run={runMapsLocalScan} />, "margin-left:12px;");
  }
}

/**
 * Selected business / place page: bar under the rating + category row.
 * Maps swaps the heading and the URL at different moments when you move between
 * listings, so the mount is keyed on both and the bar only shows data whose
 * name matches the heading on screen.
 */
function scanPlace() {
  const fid = featureIdFromUrl(location.href);
  const h1 = document.querySelector("h1.DUwDvf");
  const name = h1?.textContent?.trim() ?? "";
  if (!fid || !h1 || !name || !location.pathname.startsWith("/maps/place/")) {
    unmount(placeMount);
    placeMount = null;
    return;
  }
  const key = `${fid}|${name}`;
  if (placeMount?.key === key && placeMount.host.isConnected) return;
  unmount(placeMount);
  const categoryRow = document.querySelector('button[jsaction$=".category"]')?.closest(".skqShb");
  const anchor = categoryRow ?? h1.parentElement;
  if (!anchor) return;
  placeMount = mount(anchor, "afterend", "place", key, <ListingBar url={location.href} expectName={name} />, "padding:0 24px;");
}

export function scanMaps() {
  scanCards();
  scanLocalScanButtons();
  scanPlace();
}
