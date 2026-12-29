import Link from "next/link";

import { Github } from "@workspace/ui/icons/social";

const REPO = "alisamadiii/ali-samadi-agency";

const stats = [
  { value: "14", label: "apps" },
  { value: "16", label: "packages" },
  { value: "1,000+", label: "commits" },
];

const stack = ["Next.js", "tRPC", "Drizzle", "Better Auth", "Astro", "SwiftUI"];

// Open-source monorepo behind everything on this page.
export function RepoCard() {
  return (
    <Link
      href={`https://github.com/${REPO}`}
      target="_blank"
      rel="noopener noreferrer"
      className="group motion-opacity-in-0 motion-translate-y-in-[12px] motion-duration-500 motion-ease-out block rounded-2xl border border-black/10 p-5 transition duration-300 hover:-translate-y-0.5 hover:border-black/20 hover:shadow-[0_12px_30px_rgb(0_0_0/0.08)] dark:border-white/10 dark:hover:border-white/20 dark:hover:shadow-[0_12px_30px_rgb(0_0_0/0.4)]"
    >
      <div className="flex items-center gap-3">
        <span className="bg-foreground text-background flex size-9 shrink-0 items-center justify-center rounded-[28%] [corner-shape:squircle] supports-[corner-shape:squircle]:rounded-[50%]">
          <Github className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{REPO}</p>
          <p className="text-muted-foreground text-xs">Open source monorepo</p>
        </div>
        <span className="text-muted-foreground rounded-full border border-black/10 px-2 py-0.5 text-[0.7rem] dark:border-white/15">
          Public
        </span>
      </div>

      <p className="text-muted-foreground mt-4 text-sm leading-relaxed">
        One codebase behind everything here: the agency site, Client Hub,
        admin, API, an iOS app and the shared packages they run on. Designed,
        built and shipped by me.
      </p>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <dl className="flex gap-6">
          {stats.map((s) => (
            <div key={s.label}>
              <dt className="sr-only">{s.label}</dt>
              <dd className="text-lg font-semibold tracking-tight">
                {s.value}
                <span className="text-muted-foreground ml-1 text-xs font-normal">
                  {s.label}
                </span>
              </dd>
            </div>
          ))}
        </dl>
        <ul className="text-muted-foreground/70 flex flex-wrap gap-x-2 text-[0.7rem]">
          {stack.map((t, i) => (
            <li key={t}>
              {i > 0 && <span className="mr-2">·</span>}
              {t}
            </li>
          ))}
        </ul>
      </div>
    </Link>
  );
}
