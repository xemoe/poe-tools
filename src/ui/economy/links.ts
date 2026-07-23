// src/ui/economy/links.ts -- external links for the item detail panel. Pure
// URL builders; no DOM, no React. The page itself still fetches nothing --
// these are hrefs the USER may choose to open in a new tab.
import type { EconomyLine } from "../../engine/economy"
import type { Game } from "../../engine/game"

const TRADE_BASE: Record<Game, string> = {
  poe1: "https://www.pathofexile.com/trade/search/",
  poe2: "https://www.pathofexile.com/trade2/search/poe2/",
}

const isUniqueBucket = (ninjaType: string): boolean => ninjaType.startsWith("Unique")

/**
 * Official trade-site search for this line in `league`, or null for lines the
 * in-game Currency Exchange handles (line.exchange -- swapping at the NPC
 * beats a trade whisper, so no link). Uniques search name+type (the base
 * alone would mix every unique on that base); everything else searches the
 * base type. Older uploaded snapshots predate the exchange flag; their
 * currency lines get a trade link, which is harmless -- the search works.
 */
export function tradeUrl(game: Game, league: string, line: Pick<EconomyLine, "name" | "baseType" | "ninjaType" | "exchange">): string | null {
  if (line.exchange) return null
  const query =
    isUniqueBucket(line.ninjaType) && line.name !== line.baseType
      ? { query: { name: line.name, type: line.baseType } }
      : { query: { type: line.baseType } }
  return `${TRADE_BASE[game]}${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(query))}`
}

const POEDB_BASE: Record<Game, string> = {
  poe1: "https://poedb.tw/us/",
  poe2: "https://poe2db.tw/us/",
}

/** poedb/poe2db page for the line's display name. poedb slugs are the name
 * with spaces as underscores ("Maven's_Writ"); everything else URL-encodes. */
export function poedbUrl(game: Game, line: Pick<EconomyLine, "name">): string {
  return `${POEDB_BASE[game]}${encodeURIComponent(line.name.replace(/ /g, "_"))}`
}
