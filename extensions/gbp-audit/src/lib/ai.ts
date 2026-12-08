// Claude straight from the extension (personal tool: the key lives in chrome.storage.local).

export const MODELS = [
  { id: "claude-haiku-5-5", label: "Haiku 5.5 (fast, cheap)" },
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5 (better writing)" },
];

export type AiSettings = { apiKey: string; model: string };

export async function getAiSettings(): Promise<AiSettings> {
  const r = await chrome.storage.local.get("settings:ai");
  return { apiKey: "", model: MODELS[0]!.id, ...(r["settings:ai"] as Partial<AiSettings> | undefined) };
}

export async function setAiSettings(s: AiSettings) {
  await chrome.storage.local.set({ "settings:ai": s });
}

export async function ask(system: string, prompt: string, maxTokens = 1500): Promise<string> {
  const { apiKey, model } = await getAiSettings();
  if (!apiKey) throw new Error("Add your Anthropic API key in Settings first.");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: prompt }] }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error?.message ?? `HTTP ${res.status}`);
  return (j.content as { type: string; text?: string }[])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}
