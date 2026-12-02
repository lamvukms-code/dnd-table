# Local subclass features

`subclasses.local.json` (git-ignored) holds subclass feature definitions for
non-SRD content **you own** (a published setting, homebrew, etc). The repo ships
none — see `subclasses.example.json` for the shape.

- One JSON array of `SubclassFeatureDef` (`{ id, class, subclass, level, name,
  description, uses? }`).
- `class` is a lowercase class name; `subclass` matches your sheet's subclass
  field loosely (case- and punctuation-insensitive).
- Features whose `level <= your class level` auto-populate the sheet's
  "Subclass features" section.
- `uses` (optional) renders a spend tracker: `max` is a number or
  `"cha-mod"` / `"wis-mod"` / `"con-mod"` / `"prof"`, `recharge` is
  `"short"` or `"long"`.

The file is bundled into the client build, so whoever runs the server ships it
to every player who connects.

---

# Local lore book  (`lorebook.local.json`, git-ignored)

Plain-text extraction of a setting/campaign PDF **you own**, for the DM-only
**Lore book** search screen. Generate it from your PDF:

```bash
node scripts/extract-pdf.mjs "path/to/your book.pdf" --ocr \
  --json client/src/data/lorebook.local.json
```

Shape (`lorebook.example.json`): `{ source, generatedAt, pageCount,
pages: [{ page, text }], threads?: [...] }`. `pages` is one chunk per PDF page;
`threads` is optional hand-curated per-character story threads (Fate Weaving).
The repo ships no book text — see [`docs/LOREBOOK.md`](../../../docs/LOREBOOK.md).

# Local homebrew  (`homebrew.local.json`, git-ignored — optional seed)

Homebrew items / rules **you created** for your players, for the **Homebrew
tracker**. Shape (`homebrew.example.json`): array of
`{ id, name, kind: 'item'|'rule'|'feature'|'note', forPlayer?, rarity?,
attunement?, status: 'draft'|'live'|'retired', description, mechanics?, secret?,
notes? }`. `secret: true` = DM-only. Normally the DM edits these in-app (they
live in the room state); this file is just an optional starting seed.

---

# Local species  (`species.local.json`, git-ignored)

Species (races) from a setting book **you own**. The repo ships none — see `species.example.json`.
An array of `SpeciesDef`: `{ id, name, blurb?, creatureType?, size?, speed, movement?, darkvision?, spells?: [{ name, level, minLevel? }], features: [{ id, name, description, level?, uses?: { max: number|"prof", recharge: "short"|"long" } }] }`.

Pick a species on the character sheet: it sets the base speed, adds the granted spells (cantrip, and
"always prepared" ones from their level), and lists the traits — with pip trackers for limited-use
ones that reset on a short / long rest. Changing species swaps everything cleanly.

---

# Campaign reference data  (all git-ignored, all optional — see `client/src/campaignData.ts`)

The repo ships no campaign content. Drop any of these in this folder and restart Vite;
a missing file = empty list, and its topbar button hides itself.

| File | Shape | Used by |
|---|---|---|
| `backgrounds.local.json` | `BackgroundDef[]` | sheet background picker |
| `npcs.local.json` | `Statblock[]` (`tags` like `"ch3-..."` group by chapter) | DM **NPC** panel |
| `npcChapters.local.json` | `{ "<chapter tag>": "Pretty name" }` | NPC panel chapter filter |
| `heirlooms.local.json` | `HeirloomDef[]` | **🏺 Bảo vật** panel (level-gated properties) |
| `hordes.local.json` | `Partial<HordeState>` (see `hordes.example.json`) | **🧟 Horde swarm**: "Nạp mẫu campaign" seeds settlements + horde score |
| `travel.local.json` | `Partial<TravelState>` (see `travel.example.json`) | **🧭 Di chuyển**: "Nạp dữ liệu campaign" seeds places (pins on `/art/travel/…` map, x/y 0..1) + random-encounter tables |
| `factions.local.json` | `Partial<WorldInfluenceState>` (see `factions.example.json`) | **🌐 Ảnh hưởng thế giới**: "Nạp mẫu campaign" seeds factions + relations |
| `zones.local.json` | `{ code, name, readAloud?, dmNotes?, chapter? }[]` | zone tool search/auto-fill |
| `bestiaryGroups.local.json` | `BestiaryGroupDef[]` (`{ key, label, tags?, sources?, open? }`, in display order) | Bestiary panel + drag-to-map palette groups |
| `zoneLayouts.local.json` | `{ "<map file id>": { chapter, rooms: [{code,x,y,w,h}] } }` | auto-zones for a known map |
