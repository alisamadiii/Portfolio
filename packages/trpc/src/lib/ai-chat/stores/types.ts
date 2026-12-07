import type { ChatProductOptions } from "@workspace/drizzle/schema";

export type ProductInput = {
  externalId: string;
  name: string;
  priceCents: number | null;
  currency: string;
  imageUrl: string | null;
  url: string | null;
  details: string;
  attrs: Record<string, string | number | boolean>;
  available: boolean;
  options?: ChatProductOptions;
};
