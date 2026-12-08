import type { ComponentPropsWithoutRef } from "react";

/** Stand-in for next/link in the ported hub primitives: a plain anchor. */
export function Link({ href, ...props }: ComponentPropsWithoutRef<"a"> & { href: string }) {
  return <a href={href} {...props} />;
}
