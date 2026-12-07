// Shared notification shapes. Pure: imported by both the api and the hub.

export type NotificationIcon =
  | "user-plus"
  | "message-circle"
  | "user"
  | "credit-card"
  | "star"
  | "rocket"
  | "gauge"
  | "users"
  | "shopping-bag"
  | "clipboard"
  | "bell";

// The icon comes from the type's family ("billing.failed" → billing), so a
// new variation of an existing family needs no entry here.
const ICON_BY_FAMILY: Record<string, NotificationIcon> = {
  lead: "user-plus",
  chat: "message-circle",
  account: "user",
  billing: "credit-card",
  review: "star",
  publish: "rocket",
  usage: "gauge",
  team: "users",
  order: "shopping-bag",
  update: "clipboard",
};

export const notificationIcon = (type: string): NotificationIcon =>
  ICON_BY_FAMILY[type.split(".")[0] ?? ""] ?? "bell";

/** What the stream pushes and the list returns (dates as ISO strings). */
export type NotificationItem = {
  id: string;
  projectId: string | null;
  projectName: string | null;
  projectLogoUrl: string | null;
  type: string;
  title: string;
  body: string | null;
  imageUrl: string | null;
  href: string | null;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
};
