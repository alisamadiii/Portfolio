"use client";

import * as React from "react";
import { Play } from "lucide-react";

const SRC = "https://cdn.alisamadii.com/marketing/Ali-Samadi-Portfolio.mp4";
const POSTER = "/intro-poster.jpg";

// Who I am and what I do, in 2 minutes. Nothing downloads until Play.
export function IntroVideo() {
  const ref = React.useRef<HTMLVideoElement>(null);
  const [started, setStarted] = React.useState(false);

  const play = () => {
    setStarted(true);
    ref.current?.play().catch(() => {});
  };

  return (
    <div className="motion-opacity-in-0 motion-translate-y-in-[12px] motion-duration-500 motion-ease-out relative aspect-video overflow-hidden rounded-2xl border border-black/10 bg-black dark:border-white/10">
      <video
        ref={ref}
        src={SRC}
        poster={POSTER}
        preload="none"
        playsInline
        controls={started}
        className="size-full object-cover"
      />
      {!started && (
        <button
          type="button"
          onClick={play}
          aria-label="Play intro video"
          className="group absolute inset-0 flex items-center justify-center"
        >
          <span className="flex size-16 items-center justify-center rounded-full bg-white text-black shadow-[0_8px_30px_rgb(0_0_0/0.35)] transition duration-300 group-hover:scale-105">
            <Play className="ml-0.5 size-6 fill-current" />
          </span>
          <span className="absolute right-3 bottom-3 rounded-full bg-black/60 px-2.5 py-1 text-xs text-white backdrop-blur">
            Who I am and what I do · 2:21
          </span>
        </button>
      )}
    </div>
  );
}
