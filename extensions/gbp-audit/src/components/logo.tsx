import type { SVGProps } from "react";

/** Agency "A" mark (packages/ui/src/icons/logo.tsx), currentColor. */
export function LogoMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 100 100" fill="none" aria-hidden {...props}>
      <path
        d="M70.5869 82.0243H97.8874V100H70.5869V82.0243ZM46.4913 0L34.6717 20.9415H48.0666L29.2434 54.293H58.894L70.5869 33.576V57.6897H13.9329L2.11328 78.6276H15.5081L3.44588 100H33.1L45.1623 78.6276H97.8874V0H46.4913Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Coral rounded tile with the ink "A": the app icon. */
export function LogoTile({ size = 28 }: { size?: number }) {
  return (
    <span
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-[7px] bg-coral text-ink"
    >
      <LogoMark style={{ width: size * 0.56, height: size * 0.56 }} />
    </span>
  );
}
