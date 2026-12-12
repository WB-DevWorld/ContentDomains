// Turns rows pasted from a spreadsheet or CSV export into keyword import rows (M-034).
// Cells are passed on exactly as given; an empty cell stays empty and the server
// rejects values a source does not measure. Nothing is estimated here.
export type KeywordSource = "search_trends" | "dataforseo";
export type PastedRow = { keyword: string; monthlySearchVolume?: string; competition?: string; cpcUsd?: string; trendIndex?: string };

export const PASTE_COLUMNS: Record<KeywordSource, string> = {
  dataforseo: "keyword, monthly search volume, competition (0 to 1), cost per click in USD",
  search_trends: "keyword, interest (0 to 100)",
};

export function parsePastedKeywords(text: string, source: KeywordSource): PastedRow[] {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const cells = lines.map(line => (line.includes("\t") ? line.split("\t") : line.split(",")).map(cell => cell.trim().replace(/^"(.*)"$/, "$1").trim()));
  if (cells.length && /keyword/i.test(cells[0][0] ?? "") && cells[0].slice(1).some(cell => cell && !/^[\d.,$%]+$/.test(cell))) cells.shift();
  return cells.filter(row => row[0]).map(row => {
    const value = (cell?: string) => cell ? cell.replace(/^\$/, "") : undefined;
    return source === "dataforseo"
      ? { keyword: row[0], monthlySearchVolume: value(row[1]), competition: value(row[2]), cpcUsd: value(row[3]) }
      : { keyword: row[0], trendIndex: value(row[1]) };
  });
}

/** "name | link | date | note" per line, for ranking sources. */
export function parseSourceLines(text: string) {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const [name = "", url = "", retrievedOn = "", note = ""] = line.split("|").map(part => part.trim());
    return { name, ...(url ? { url } : {}), retrievedOn, ...(note ? { note } : {}) };
  });
}
export const sourceLines = (sources: { name: string; url?: string; retrievedOn: string; note?: string }[]) =>
  sources.map(source => [source.name, source.url ?? "", source.retrievedOn, source.note ?? ""].join(" | ").replace(/( \| )+$/, "")).join("\n");

/** "style name | evidence" per line, in ranking order. */
export function parseEntryLines(text: string) {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const at = line.indexOf("|");
    return at < 0 ? { styleName: line, evidence: "" } : { styleName: line.slice(0, at).trim(), evidence: line.slice(at + 1).trim() };
  });
}
export const entryLines = (entries: { styleName: string; evidence: string }[]) => entries.map(entry => `${entry.styleName} | ${entry.evidence}`).join("\n");
