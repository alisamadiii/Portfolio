import "server-only";

import { sanitizeText } from "./shared";

// Uploaded knowledge files → plain text. TXT / MD / CSV read as is, PDF via
// pdf-parse. Anything else is refused up front (the hub shows the message).

export const FILE_MAX_BYTES = 10 * 1024 * 1024;
export const FILE_TYPES: Record<string, string> = {
  "text/plain": "txt",
  "text/markdown": "md",
  "text/csv": "csv",
  "application/pdf": "pdf",
};

export const fileKind = (name: string, contentType: string): "txt" | "md" | "csv" | "pdf" | null => {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "txt" || ext === "md" || ext === "csv" || ext === "pdf") return ext;
  const byType = FILE_TYPES[contentType.split(";")[0]!.trim()];
  return (byType as "txt" | "md" | "csv" | "pdf" | undefined) ?? null;
};

export const UNSUPPORTED_FILE_MESSAGE = "Upload a PDF, TXT, Markdown or CSV file. Word documents and images aren't read yet.";

export async function extractFileText(bytes: Uint8Array, name: string, contentType: string): Promise<string> {
  const kind = fileKind(name, contentType);
  if (!kind) throw new Error(UNSUPPORTED_FILE_MESSAGE);
  if (kind === "pdf") {
    const mod = await import("pdf-parse");
    const pdfParse = (mod as unknown as { default?: typeof mod }).default ?? mod;
    const parsed = await (pdfParse as unknown as (b: Buffer) => Promise<{ text: string }>)(Buffer.from(bytes));
    return sanitizeText(parsed.text, 400_000);
  }
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (kind === "csv") return sanitizeText(csvToLines(text), 400_000);
  return sanitizeText(text, 400_000);
}

/** CSV → "header: value" lines per row so the model reads it like a table. */
export const csvToLines = (csv: string): string => {
  const rows = parseCsv(csv);
  if (rows.length < 2) return rows.map((r) => r.join(", ")).join("\n");
  const [header, ...body] = rows;
  return body
    .filter((r) => r.some((c) => c.trim()))
    .map((r) => header!.map((h, i) => `${h.trim() || `col${i + 1}`}: ${(r[i] ?? "").trim()}`).filter((l) => !l.endsWith(": ")).join(" · "))
    .join("\n");
};

/** Small RFC 4180 parser (quotes, escaped quotes, CRLF). */
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
};
