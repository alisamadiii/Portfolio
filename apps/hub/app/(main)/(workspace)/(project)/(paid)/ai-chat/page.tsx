"use client";

import { AiChatPage } from "@/components/ai-chat/ai-chat-page";
import { DocumentTitle } from "@/components/document-title";

export default function ProjectAiChatPage() {
  return (
    <>
      <DocumentTitle title="AI chat" />
      <AiChatPage />
    </>
  );
}
