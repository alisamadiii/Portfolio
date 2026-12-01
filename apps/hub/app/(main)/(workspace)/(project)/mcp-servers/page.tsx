import type { Metadata } from "next";

import { McpServersPage } from "@/components/mcp/mcp-servers-page";

export const metadata: Metadata = { title: "MCP Servers" };

export default function Page() {
  return <McpServersPage />;
}
