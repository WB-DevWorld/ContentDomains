// Pure helpers for the channels setting (M-117); no Medusa imports, so tests run them directly.

/** The channels setting: channel id -> codes of the companies whose products it sells. */
export type ChannelCompanies = Record<string, string[]>

/** Channel ids whose setting lists the company (pure; tested). */
export function channelIdsFor(code: string, setting: ChannelCompanies): string[] {
  return Object.entries(setting).filter(([, codes]) => codes.includes(code)).map(([id]) => id)
}

/** Adds a company to the channels named, unless the channel is fixed (pure; tested). */
export function withCompany(setting: ChannelCompanies, code: string, channelIds: string[], fixed: string[] = []): ChannelCompanies {
  const next: ChannelCompanies = { ...setting }
  for (const id of channelIds) {
    if (fixed.includes(id)) throw new Error(`Channel ${id} is fixed and cannot sell ${code}`)
    next[id] = [...new Set([...(next[id] ?? []), code])]
  }
  return next
}

