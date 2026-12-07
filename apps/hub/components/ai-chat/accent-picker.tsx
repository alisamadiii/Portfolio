"use client";

import { useEffect, useRef, useState } from "react";
import { Pipette } from "lucide-react";
import { HexColorPicker } from "react-colorful";

import { COLOR_PRESETS, HEX_RE } from "@workspace/trpc/lib/ai-chat/shared";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { cn } from "@workspace/ui/lib/utils";

import { Button } from "@/components/ds/ui/button";
import { SegmentedTabs } from "@/components/ds/ui/tabs";
import { averageColor } from "@/lib/color";

// The accent color: a real picker, or a pin dragged over the business logo to
// lift a color straight from it (plus the browser's screen eyedropper where it
// exists). Every path ends in onChange(hex) like the preset swatches.

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };

export function AccentPicker({ value, onChange, logoUrl }: { value: string; onChange: (hex: string) => void; logoUrl: string | null }) {
  const [tab, setTab] = useState<"picker" | "logo">("picker");
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const set = (hex: string) => onChange(hex.toUpperCase());
  const eyeDropper = typeof window !== "undefined" ? (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper : undefined;
  const fromScreen = async () => {
    try {
      const r = await new eyeDropper!().open();
      if (HEX_RE.test(r.sRGBHex)) set(r.sRGBHex);
    } catch {
      /* cancelled */
    }
  };
  return (
    <Popover>
      <PopoverTrigger aria-label="Pick a color" className="ml-1 inline-flex h-9 items-center gap-2 rounded-control border border-line-strong bg-surface px-2.5 text-sm hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral">
        <span className="size-4 rounded-sm" style={{ backgroundColor: value }} />
        {value}
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className="w-[288px] gap-3 rounded-card border border-line bg-surface p-3 text-ink shadow-sm ring-0">
        {logoUrl && (
          <SegmentedTabs items={[{ id: "picker", label: "Picker" }, { id: "logo", label: "From logo" }]} value={tab} onChange={(id) => setTab(id as "picker" | "logo")} label="Color source" />
        )}
        {tab === "logo" && logoUrl ? (
          <LogoSampler logoUrl={logoUrl} value={value} onPick={set} />
        ) : (
          <div className="flex flex-col gap-3">
            <HexColorPicker color={value} onChange={set} style={{ width: "100%", height: 168 }} />
            <div className="flex items-center gap-2">
              <label className="inline-flex h-8 items-center gap-2 rounded-control border border-line-strong bg-surface px-2 text-[13px]">
                <span className="size-3.5 rounded-sm" style={{ backgroundColor: HEX_RE.test(text) ? text : value }} />
                <input value={text} onChange={(e) => { setText(e.target.value); if (HEX_RE.test(e.target.value)) set(e.target.value); }} className="w-[70px] bg-transparent outline-none" aria-label="Hex color" maxLength={7} />
              </label>
              <span className="ml-auto flex items-center gap-1.5">
                {COLOR_PRESETS.map((c) => (
                  <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => set(c)} className={cn("size-5 rounded-full ring-offset-1 ring-offset-surface", value.toLowerCase() === c.toLowerCase() && "ring-2 ring-ink")} style={{ backgroundColor: c }} />
                ))}
              </span>
            </div>
            {eyeDropper && (
              <Button size="sm" icon={<Pipette className="size-3.5" />} onClick={() => void fromScreen()} className="self-start">Pick from screen</Button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

const SIZE = 240;

/** The logo on a canvas with a draggable pin; the 3×3 patch under the pin becomes the color. */
function LogoSampler({ logoUrl, value, onPick }: { logoUrl: string; value: string; onPick: (hex: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pin, setPin] = useState<{ x: number; y: number } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d", { willReadFrequently: true });
      if (!canvas || !ctx) return;
      ctx.clearRect(0, 0, SIZE, SIZE);
      const scale = Math.min(SIZE / img.width, SIZE / img.height, 1) || 1;
      const w = img.width * scale, h = img.height * scale;
      ctx.drawImage(img, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
      setState("ready");
    };
    img.onerror = () => setState("error");
    img.src = `/api/logo?url=${encodeURIComponent(logoUrl)}`;
  }, [logoUrl]);
  const sample = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || state !== "ready") return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(SIZE - 1, Math.round(((clientX - rect.left) / rect.width) * SIZE)));
    const y = Math.max(0, Math.min(SIZE - 1, Math.round(((clientY - rect.top) / rect.height) * SIZE)));
    setPin({ x, y });
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const hex = ctx && averageColor(ctx.getImageData(Math.max(0, x - 1), Math.max(0, y - 1), 3, 3).data);
    if (hex) onPick(hex);
  };
  return (
    <div className="flex flex-col gap-2">
      <div
        className="relative mx-auto size-[240px] cursor-crosshair touch-none overflow-hidden rounded-inner border border-line bg-[conic-gradient(var(--color-canvas-2)_25%,transparent_0_50%,var(--color-canvas-2)_0_75%,transparent_0)] bg-[length:16px_16px]"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); sample(e.clientX, e.clientY); }}
        onPointerMove={(e) => { if (e.buttons & 1) sample(e.clientX, e.clientY); }}
      >
        <canvas ref={canvasRef} width={SIZE} height={SIZE} className="size-full" aria-label="Business logo, tap or drag to pick a color" />
        {pin && (
          <span
            className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.5)]"
            style={{ left: pin.x, top: pin.y, backgroundColor: value }}
            aria-hidden
          />
        )}
        {state !== "ready" && (
          <span className="absolute inset-0 flex items-center justify-center bg-surface/80 text-[13px] text-dim">{state === "loading" ? "Loading logo…" : "Couldn't load the logo."}</span>
        )}
      </div>
      <div className="flex items-center justify-between text-[13px]">
        <span className="text-dim">{pin ? "Drag the pin to adjust." : "Tap the logo to drop the pin."}</span>
        <span className="inline-flex items-center gap-1.5 font-medium"><span className="size-3.5 rounded-sm border border-line" style={{ backgroundColor: value }} />{value}</span>
      </div>
    </div>
  );
}
