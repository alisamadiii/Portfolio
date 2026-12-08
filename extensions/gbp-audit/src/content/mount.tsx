import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import css from "../styles/inject.css?inline";

const HOST_ATTR = "data-gbp-audit";
let sheet: CSSStyleSheet | null = null;

function styles(): CSSStyleSheet {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
  }
  return sheet;
}

/**
 * Document-level rules our shadow roots depend on: @font-face and Tailwind's
 * @property registrations are ignored inside a shadow root, but registered on
 * the document they apply everywhere (e.g. --tw-border-style: solid).
 */
export function installDocumentRules() {
  if (document.getElementById("gbp-audit-doc")) return;
  const style = document.createElement("style");
  style.id = "gbp-audit-doc";
  const props = css.match(/@property\s+--tw-[\w-]+\s*\{[^}]*\}/g) ?? [];
  style.textContent =
    `@font-face{font-family:"Inter Variable";font-style:normal;font-display:swap;font-weight:100 900;src:url(${chrome.runtime.getURL("fonts/inter.woff2")}) format("woff2");}` +
    props.join("");
  document.head.appendChild(style);
}

export type Mounted = { host: HTMLElement; root: Root; key: string };

/**
 * Creates a shadow-DOM host next to `anchor` and renders `node` into it.
 * Clicks inside never reach Google's handlers (cards open on click).
 */
export function mount(
  anchor: Element,
  where: InsertPosition,
  kind: string,
  key: string,
  node: ReactNode,
  hostStyle = ""
): Mounted {
  const host = document.createElement("div");
  host.setAttribute(HOST_ATTR, kind);
  host.dataset.key = key;
  host.style.cssText = `position:relative;z-index:2;${hostStyle}`;
  for (const ev of ["click", "mousedown", "mouseup", "pointerdown", "pointerup", "keydown", "wheel"]) {
    host.addEventListener(ev, (e) => e.stopPropagation());
  }
  const shadow = host.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = [styles()];
  const div = document.createElement("div");
  shadow.appendChild(div);
  anchor.insertAdjacentElement(where, host);
  const root = createRoot(div);
  root.render(node);
  return { host, root, key };
}

export function unmount(m: Mounted | null | undefined) {
  if (!m) return;
  m.root.unmount();
  m.host.remove();
}

/** Our host directly inside/after an element, if already mounted. */
export function findHost(scope: ParentNode, kind: string): HTMLElement | null {
  return scope.querySelector(`[${HOST_ATTR}="${kind}"]`);
}
