// src/ui/constants.ts -- context-field metadata and the small render lookups.
//
// CTX_FIELDS defaults come straight from FC.DEFAULT_CONTEXT (src/engine/evaluator.ts)
// so there is exactly one source of truth for the context fields the engine
// understands -- adding a field there and here is the only place that ever needs
// updating. tools/tests.html pins the knob COUNT, so a field added to the engine
// but forgotten here is caught.

export type CtxFieldType = "int" | "bool" | "rarity" | "enum"
export type CtxGroup = "primary" | "adv" | "poe1"

export interface CtxField {
  key: string
  label: string
  type: CtxFieldType
  group: CtxGroup
  options?: string[]
}

export const CTX_FIELDS: CtxField[] = [
  { key: "areaLevel", label: "Area level", type: "int", group: "primary" },
  { key: "itemLevel", label: "Item level", type: "int", group: "primary" },
  { key: "rarity", label: "Rarity", type: "rarity", group: "primary" },
  { key: "quality", label: "Quality", type: "int", group: "primary" },
  { key: "sockets", label: "Sockets", type: "int", group: "primary" },
  { key: "stackSize", label: "Stack size", type: "int", group: "primary" },
  { key: "corrupted", label: "Corrupted", type: "bool", group: "primary" },

  { key: "twiceCorrupted", label: "Twice corrupted", type: "bool", group: "adv" },
  { key: "mirrored", label: "Mirrored", type: "bool", group: "adv" },
  { key: "identified", label: "Identified", type: "bool", group: "adv" },
  { key: "enchanted", label: "Enchanted", type: "bool", group: "adv" },
  { key: "waystoneTier", label: "Waystone tier", type: "int", group: "adv" },
  { key: "alwaysShow", label: "AlwaysShow", type: "bool", group: "adv" },
  { key: "unidentifiedItemTier", label: "Unidentified item tier", type: "int", group: "adv" },
  { key: "gemLevel", label: "Gem level", type: "int", group: "adv" },
  { key: "dropLevel", label: "Drop level", type: "int", group: "adv" },
  { key: "width", label: "Width", type: "int", group: "adv" },
  { key: "height", label: "Height", type: "int", group: "adv" },
  { key: "isVaalUnique", label: "Is Vaal unique", type: "bool", group: "adv" },
  { key: "hasVaalUniqueMod", label: "Has Vaal unique mod", type: "bool", group: "adv" },
  // Promoted from "undecidable" to real knobs (final review). Left undecidable
  // they made the comparator THROW -- the UI showed "Internal error" and no
  // results at all -- because nothing ever pinned them. They are valid PoE2
  // keywords and sit in 72 disabled lines of the real filter, one FilterBlade
  // toggle from being live.
  // 'None' = the plain-drop preset (no filter-named crafting mods, decides
  // HasExplicitMod false); 'Unknown' = enumerate mod-worlds (slower, and every
  // mod-conditional row honestly lands in Uncertain).
  { key: "explicitMods", label: "Explicit mods", type: "enum", group: "adv", options: ["None", "Unknown"] },
  { key: "baseArmour", label: "Base armour", type: "int", group: "adv" },
  { key: "baseEvasion", label: "Base evasion", type: "int", group: "adv" },
  { key: "baseEnergyShield", label: "Base energy shield", type: "int", group: "adv" },

  // PoE1-only knobs, in their own panel: a PoE2 filter never reads them, and
  // 28 extra rows would bury the fields PoE2 users actually touch.
  { key: "mapTier", label: "Map tier", type: "int", group: "poe1" },
  { key: "linkedSockets", label: "Linked sockets", type: "int", group: "poe1" },
  { key: "corruptedMods", label: "Corrupted mods", type: "int", group: "poe1" },
  { key: "enchantmentPassiveNum", label: "Enchantment passives", type: "int", group: "poe1" },
  { key: "memoryStrands", label: "Memory strands", type: "int", group: "poe1" },
  { key: "hasSearingExarchImplicit", label: "Searing Exarch implicit tier", type: "int", group: "poe1" },
  { key: "hasEaterOfWorldsImplicit", label: "Eater of Worlds implicit tier", type: "int", group: "poe1" },
  { key: "baseDefencePercentile", label: "Base defence percentile", type: "int", group: "poe1" },
  { key: "baseWard", label: "Base ward", type: "int", group: "poe1" },
  {
    key: "influence",
    label: "Influence",
    type: "enum",
    group: "poe1",
    options: ["None", "Shaper", "Elder", "Crusader", "Hunter", "Redeemer", "Warlord"],
  },
  { key: "fracturedItem", label: "Fractured", type: "bool", group: "poe1" },
  { key: "synthesisedItem", label: "Synthesised", type: "bool", group: "poe1" },
  { key: "replica", label: "Replica", type: "bool", group: "poe1" },
  { key: "foulborn", label: "Foulborn", type: "bool", group: "poe1" },
  { key: "vestigial", label: "Vestigial", type: "bool", group: "poe1" },
  { key: "zanaMemory", label: "Zana memory", type: "bool", group: "poe1" },
  { key: "hasImplicitMod", label: "Has implicit mod", type: "bool", group: "poe1" },
  { key: "hasCruciblePassiveTree", label: "Crucible passive tree", type: "bool", group: "poe1" },
  { key: "transfiguredGem", label: "Transfigured gem", type: "bool", group: "poe1" },
  { key: "imbued", label: "Imbued", type: "bool", group: "poe1" },
  { key: "scourged", label: "Scourged", type: "bool", group: "poe1" },
  { key: "alternateQuality", label: "Alternate quality", type: "bool", group: "poe1" },
  { key: "shaperItem", label: "Shaper item", type: "bool", group: "poe1" },
  { key: "elderItem", label: "Elder item", type: "bool", group: "poe1" },
  { key: "blightedMap", label: "Blighted map", type: "bool", group: "poe1" },
  { key: "uberBlightedMap", label: "Uber blighted map", type: "bool", group: "poe1" },
  { key: "elderMap", label: "Elder map", type: "bool", group: "poe1" },
  { key: "shapedMap", label: "Shaped map", type: "bool", group: "poe1" },
  {
    key: "gemQualityType",
    label: "Gem quality type",
    type: "enum",
    group: "poe1",
    options: ["Superior", "Anomalous", "Divergent", "Phantasmal"],
  },
]

export const RARITY_OPTIONS = ["Normal", "Magic", "Rare", "Unique"]

export const NAMED_COLOR: Record<string, string> = {
  Red: "#e0463b", Green: "#4caf50", Blue: "#4a90e2", Brown: "#8b5a2b",
  Yellow: "#f4d03f", Cyan: "#26c6da", Grey: "#9aa0a6", Gray: "#9aa0a6",
  Orange: "#f39c12", Pink: "#f06292", Purple: "#9b59b6", White: "#f5f5f5",
  Black: "#2b2b2b",
}

export const SHAPE_GLYPH: Record<string, string> = {
  Circle: "●", Diamond: "◆", Hexagon: "⬢", Square: "■",
  Star: "★", Triangle: "▲", Cross: "✚", Moon: "☾",
  Kite: "◈", Pentagon: "⬟", Raindrop: "▽", UpsideDownHouse: "⌂",
}

export const DEBOUNCE_MS = 400

// Items per FC.compare slice. A full PoE1-pair pass is ~2.2s in one synchronous
// call; slicing (~150 items ≈ ~130ms/slice on the same hardware) lets the main
// thread paint progress between slices. mergeCompareResults() makes the sliced
// result provably identical to the monolithic one (golden test pins it).
// Known ceiling: item cost is uneven (PoE1's six abyss rings measure ~100ms
// EACH and sit adjacent in the item set), so one slice can spike to ~600ms.
// Upgrade path if that ever matters: adapt the slice size to measured slice
// time instead of a fixed count.
export const COMPARE_CHUNK_ITEMS = 150

export type ViewId = "diff" | "side" | "all" | "strict" | "rules"

export const VIEW_TABS: { id: ViewId; label: string }[] = [
  { id: "diff", label: "Differences" },
  { id: "side", label: "Side by side" },
  { id: "all", label: "All items" },
  { id: "strict", label: "Strictness" },
  { id: "rules", label: "Rule diff" },
]

/** The views that render ITEM tables, and so wear the filter bar + category
 * cards. Strictness reports totals over the whole comparison and Rule diff is
 * about blocks, not items -- filtering either would answer a question nobody
 * asked. */
export const FILTERABLE_VIEWS: ViewId[] = ["diff", "side", "all"]

// Rows per page in the All-items view. The real filters derive ~2.6k items and
// every row draws two styled chips, so rendering the lot janks the tab switch
// for a second or more. Known ceiling: fixed size, no virtualisation -- swap in
// a windowed list if the item set ever grows an order of magnitude.
export const ALL_ITEMS_PAGE_SIZE = 100

/** Plain-words name for each comparison bucket, for the All-items Result
 * column. Same wording as the Strictness view's bucket table. */
export const BUCKET_LABELS: Record<string, string> = {
  onlyTheirsShows: "Only theirs shows",
  onlyMineShows: "Only yours shows",
  bothShowDiffer: "Both show, styled differently",
  bothHideSoundDiffer: "Both hide, drop sound differs",
  bothShowSame: "Both show, same styling",
  bothHide: "Both hide",
  agreeVisibilityUnknown: "Same, visibility unknowable",
  uncertain: "Uncertain",
}
