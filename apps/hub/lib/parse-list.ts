/** "name, phone, " → ["name", "phone"]: comma list typed by a person, parsed once on blur, never per keystroke. */
export const parseList = (text: string, max = 6): string[] => {
  const out: string[] = [];
  for (const part of text.split(",")) {
    const v = part.trim();
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= max) break;
  }
  return out;
};
