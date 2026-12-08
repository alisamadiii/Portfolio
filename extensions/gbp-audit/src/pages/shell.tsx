import type { ReactNode } from "react";
import { History } from "lucide-react";

import { LogoTile } from "../components/logo";

/** 56px top bar + 1120px content column, hub layout. */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-line bg-surface px-6">
        <a href="#/" className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
          <LogoTile size={28} />
          GBP Audit
        </a>
        <nav className="flex items-center gap-1 text-sm">
          <a href="#/" className="inline-flex h-9 items-center gap-2 rounded-control px-3 text-ink-3 hover:bg-hover">
            <History className="size-4" /> History
          </a>
          <a href="#/categories" className="inline-flex h-9 items-center rounded-control px-3 text-ink-3 hover:bg-hover">
            Categories
          </a>
          <a href="#/settings" className="inline-flex h-9 items-center rounded-control px-3 text-ink-3 hover:bg-hover">
            Settings
          </a>
        </nav>
      </header>
      <main className="mx-auto flex max-w-[1120px] flex-col gap-6 px-6 py-8 max-md:px-4">{children}</main>
    </div>
  );
}

export function PageHeader({ title, suffix, text, actions }: { title: ReactNode; suffix?: ReactNode; text?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-ink">
          {title}
          {suffix && <span className="text-dim"> · {suffix}</span>}
        </h1>
        {text && <p className="text-sm text-dim">{text}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
