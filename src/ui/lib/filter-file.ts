// src/ui/lib/filter-file.ts -- what "a loaded filter file" is to this UI, and
// how a dropped File becomes one. Pure data in, pure data out; nothing here
// ever writes anywhere.
import type { Block, SourceLine } from "../../engine/types"
import type { Game } from "../../engine/game"
import { engine } from "../fc"

export interface LoadedFilter {
  name: string
  text: string
  /** Which game the filter's own header banner says it is for -- null when there
      is no banner. Display + cross-game warning only; the engine is game-agnostic. */
  game: Game | null
  blocks: Block[]
  unparsed: SourceLine[]
  ambiguousDisabled: SourceLine[]
  /** Blocks carrying a line this engine could not read. They are NOT skipped and
      NOT evaluated as if the line were absent (that silently turned a conditional
      Show into an unconditional one) -- they become an unknown branch point, and
      they are LISTED in the banner, not merely counted. */
  unevaluatable: Block[]
  activeCount: number
  totalCount: number
  looksLikeFilter: boolean
  error: string | null
}

export async function loadFilterFile(file: File): Promise<LoadedFilter> {
  try {
    const text = await file.text()
    const parsed = engine().parseFilter(text)
    const activeCount = parsed.blocks.filter((b) => b.enabled).length
    return {
      name: file.name,
      text,
      game: engine().detectGame(text),
      blocks: parsed.blocks,
      unparsed: parsed.unparsed,
      ambiguousDisabled: parsed.ambiguousDisabled,
      unevaluatable: parsed.blocks.filter((b) => b.enabled && b.unevaluatable),
      activeCount,
      totalCount: parsed.blocks.length,
      looksLikeFilter: parsed.blocks.length > 0,
      error: null,
    }
  } catch (err: unknown) {
    return {
      name: file.name,
      text: "",
      game: null,
      blocks: [],
      unparsed: [],
      ambiguousDisabled: [],
      unevaluatable: [],
      activeCount: 0,
      totalCount: 0,
      looksLikeFilter: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}
