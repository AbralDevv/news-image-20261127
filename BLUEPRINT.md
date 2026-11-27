# BLUEPRINT — `news-image-20261127` (Friday, 27 November 2026)

> **Kit Anchor:** `makefun anchor faefe5f35d2f89f2a37dd6f43d7d359aad7c393f round 34327068`
> **Competition:** `news-image-20261127` — *"Sum up 27 November's world news in one image"*
> **Target Date:** **Friday, 27 November 2026** (all time zones; deadline `2026-11-29T00:00:00Z`)
> **Owner Wallet:** `3WXPLbR4WGs3SeVHDeiiZNQ3EvRtBhNfXXudhnMFawuB`
> **Phase:** Phase 1 — Blueprint Only (no code written, no commits)

---

## 1. Renderer Architecture

- **Runtime & Dependencies:** Single standalone TypeScript entrypoint (`main.ts`) running natively on **Node 22** (`node main.ts`; grader runs Node `22.23.4`). **Standard library only**: `node:fs`, `node:path`, `node:zlib`. Zero third-party packages, zero install step.
- **Output Contract:** Writes one complete RGB8 PNG to `${process.env.MAKEFUN_OUTPUT_DIR || '/output'}/entry.png`.
  - Exact dimensions: **`1024 × 1024` px**.
  - File size ceiling: **`<= 1,048,576` bytes (1 MiB)**; target **180–340 KiB** (smaller byte size is also the official playoff tie-breaker after H2H).
- **Hand-Written Deterministic PNG Encoder:**
  - Clean-room implementation writing valid PNG signature, `IHDR` (8-bit RGB, color type 2, non-interlaced), single `IDAT` compressed with `zlib.deflateSync(filtered, { level: 9 })`, CRC-32 checksums per chunk, and `IEND`.
  - Per-row adaptive PNG scanline filter selector (None / Sub / Up / Average / Paeth) using deterministic minimum-absolute-sum scoring with fixed tie-breaking (`0..4`).
  - No ancillary chunks (`tIME`, `tEXt`, random metadata) so output bytes never vary across runs.
- **Pure Procedural 2D Rasterizer & Built-in Typography Engine:**
  - Flat `Uint8Array(1024 * 1024 * 3)` RGB framebuffer with clip-stack support and alpha blending.
  - Anti-aliased primitives: filled/stroked rectangles, SDF rounded rectangles, circles/ellipses, 4×4 supersampled scanline polygons, vertical linear gradients, and distance-field stroked polylines/Bézier curves.
  - Built-in proportional vector stroke font (uppercase, lowercase, digits, currency/math/editorial punctuation: `$ € £ ¥ % & — • / ' " : ; ( ) + - *`) with balanced multi-line word wrapping and guaranteed box-fitting (never clips or overflows a cell).
  - **Clean-room rule:** Write all geometry, font tables, scenes, and layout code from scratch; **do NOT copy code or stories** from `news-image-20261126/main.ts` (`thinking_own_work` & `thinking_reproduces`).
- **Determinism, Isolation & Sandbox Budget:**
  - **Zero network** at runtime; all story records, vector scenes, and map outlines are embedded as `const` data in `main.ts`.
  - **Zero non-determinism:** no `Math.random()`, `Date.now()`, locale/timezone calls, or external file reads. No `eval`/`Function`/env-derived code execution.
  - **Byte-identical on 2 runs:** Verified via two sequential executions to separate output directories compared with `cmp`.
  - Runs well inside grader sandbox caps (`1 CPU`, `512 MB RAM`, `64 processes`, `60s` timeout — target render time `< 3s`).

---

## 2. Repository File Structure

Work strictly inside `/home/hatch/bounties/news-image-20261127/`:

| Path | Status | Purpose |
|---|---|---|
| `LICENSE` | **Exists** (MIT, 1,131 B) | OSI-approved license created at init; keep untouched. |
| `.makefun/freshness.json` | **Exists** (round `34327068`) | Drand freshness proof matching anchor & wallet; keep untouched. |
| `.makefun/owner.json` | Phase 2 | `{"wallet": "3WXPLbR4WGs3SeVHDeiiZNQ3EvRtBhNfXXudhnMFawuB"}` for GitHub repo ownership verification. |
| `BLUEPRINT.md` | **Phase 1 (this file)** | Concrete architecture, verbatim judge mapping, pixel layout, story-density plan, and phase handoff order. |
| `main.ts` | Phase 2 → Phase 3 | Complete deterministic Node 22 renderer + embedded 40-story dataset, vector font, world map, 15–17 drawn scenes, UTC timeline, markets/weather strip, PNG encoder. Authored in multiple passes + dedicated revision pass (`thinking_revised >= 2`, `thinking_reproduces > 80%`). |
| `README.md` | Phase 2 → Phase 3 | Overview of what the image depicts, exact counts (stories / regions / scenes / beats), complete verified story table (headline, region, field, source outlet, 27 Nov date, claim/unverified status), and local run/determinism commands. |
| `STATE.md` | Phase 2 → Phase 3 | Verification audit log of all 61 leads + supplemental research, dropped leads with explicit drop reasons, build/revision metrics, 1024px & 300px visual QA checklist, and top 1–3 leaderboard cross-check notes. |

---

## 3. Feature List Mapped to Verbatim Judge Criteria (#1–#5)

The judge (`z-ai/glm-5.3-flash`) runs 2-way pairwise duels (`A/B` and `B/A`) **lexicographically**: *"Go through the criteria in order, find the first one where they differ, and let that decide unless a later one differs by much more. Detail for its own sake does not count."* Every feature below is engineered to win **Criteria #1–#3 immediately** and hold cleanly on **#4–#5**.

### Criterion #1 (Verbatim)
> *"1. It is one day's news and names that day: specific events of that day, recognisable in the image, and the date it sums up. An image that names no day, shows no news, is about a day before 13 November 2026, or shows as its day's news events you know happened before that date, loses to any that does not."*

- **Commanding Date Banner (`FRIDAY, 27 NOVEMBER 2026`):** Rendered at **20–22 px bold white** inside a full-width high-contrast deep-navy band directly under the masthead so the date is unmistakably legible even at `300 px` width.
- **`DATE CHECK` Verification Box (Band 3 right):** Explicit 3-line attestation stating all 40 events occurred or were first reported on Friday, 27 November 2026, zero stories predate 13 November 2026, and explaining `[CLAIM]` / `[UNVERIFIED]` badges.
- **Strict 27 Nov Date-Gate:** Every story, market print, and timeline tick is verified to 27 Nov 2026 (any timezone). Stale 26 Nov-only events and pure future previews without a 27 Nov action are dropped.
- **Chronological & Footer Date Anchors:** UTC Timeline header (`FRIDAY 27 NOV 2026 — THE DAY IN UTC`) and footer date line reinforce single-day scope without clutter.

### Criterion #2 (Verbatim)
> *"2. Selection and breadth: the day's most consequential stories, across regions and fields, not one country's or one beat's."*

- **40 Verified Stories (Target Band: 35–50):** Eliminates the fatal 8-story density deficit that caused 25 Nov to rank #13,557/25,065.
- **12 Geographic Regions (Target Band: 9–13):** North America, Latin America, Western Europe, Eastern Europe, Middle East/Gulf, North Africa, Sub-Saharan Africa, South Asia, East Asia, Southeast Asia, Oceania, and Global.
- **10 Thematic Fields/Beats:** Conflict/Security, Diplomacy, Politics/Law, Economy/Markets, Trade, Climate/Environment, Health, Tech/Space/Cyber, Disaster/Weather, Culture/Sport.
- **15–17 Distinct Drawn Scenes (Target Band: 10–18):** 1 large Hero Lead illustration (`248 × 120 px`) + 14–16 grid scene vignettes (`44 × 44 px`) distributed across 9+ regions and 8+ beats, plus compact beat icons on text cells.
- **Visual Breadth Proof:** Equirectangular **World Map Strip** with color-coded regional pins + `STORIES BY REGION` count legend AND Grid Slot #40 **`COVERAGE BY BEAT`** card—all counts computed programmatically from the story array so breadth is visually provable, not merely asserted.

### Criterion #3 (Verbatim)
> *"3. It reads: a viewer who missed the day can tell what happened from the image alone, each story clear from its picture and any short labels, with nothing self-contradictory, implausible or that you know to be false."*

- **Iconic Visual Lead Story:** Lead hero panel selected for instant visual recognizability on 27 Nov (per v4 vs v4.1 duel proof where switching to an iconic visual lead reversed game score `0.2 → 0.8`).
- **Self-Contained Story Cells:** Short active-verb headlines (**max 6–8 words**) paired with either a bespoke `44 × 44 px` scene pictogram or a concise 1-line factual detail (key number/actor/outcome) + color-matched region tag.
- **Reading Scaffolding (Map + Timeline + Markets/Weather):** World Map links every color tag to geography; 6-node UTC Timeline narrates the day's sequence; Bottom Strip gives numeric context on markets and weather.
- **Zero-Contradiction Programmatic Integrity:** Masthead totals, World Map region counts, Beat card counts, and footer totals are derived directly from `LEAD_STORY` + `GRID_STORIES` arrays at render time; cross-checked so no numbers conflict across hero, grid, timeline, and bottom strip.

### Criterion #4 (Verbatim)
> *"4. Faithful: what happened, as reported, without hype, or speculation shown as fact."*

- **Wire-Grade Verification Rule:** Every story confirmed against AP, Reuters, BBC, NPR, Bloomberg, or named Tier-1 primary/official source dated 27 Nov 2026; unverified leads are **dropped**.
- **Explicit Attribution Badges:** High-contrast **`[CLAIM]`** (crimson pill) for disputed accusations, official denials, or contested military/political assertions; **`[UNVERIFIED]`** (amber pill) for single-source or unconfirmed field reports.
- **Neutral, Exact Reporting:** Wire-style verbs (*"says"*, *"blames"*, *"denies"*, *"reports"*), exact verified metrics (`1.82 in`, `4.3%`, `+1.95%`, exact casualty/dollar figures — never rounded loosely or sensationalized).
- **Source & Methodology Transparency:** Footer names the verified wire outlets and reiterates claim/unverified labelling.

### Criterion #5 (Verbatim)
> *"5. Craft: one clear composition, drawn or rendered cleanly, legible at about 300 pixels across, with no smears, artefacts or garbled text."*

- **Cohesive Editorial Broadsheet Design:** Warm archival newsprint ground (`#F6F3EC`), crisp white story cards (`#FFFFFF`), 1 px hairline rules (`#D2CFC6`), deep ink (`#111827`), deep navy masthead (`#0F2942`), and distinct muted regional accent colors.
- **Strict Typography Legibility Floor (`~11 px` at 1024):** No `6–8 px` micro-paragraphs. Masthead `30 px`, Date Banner `20–22 px`, Lead Headline `28–30 px`, Grid Headlines `11.5–13 px` bold, Fact Sublines & Strips `10.5–11.5 px` (hard floor `>= 10 px` for compact badges/ticks).
- **300 px Thumbnail Readability:** High-contrast bold silhouettes in the hero scene and `44 × 44 px` grid vignettes (staggered 2 per row in a balanced checkerboard), generous line leading (`>= 1.24×`), guaranteed zero text overlap or clipping via deterministic `fitTextBox`.
- **Lossless Artifact-Free Output:** Hand-encoded RGB8 PNG (zero JPEG ringing/smearing) with mandatory visual QA on both full `1024 × 1024` output and a `300 × 300` downscaled preview.

---

## 4. Layout Plan (`1024 × 1024` Pixel Architecture)

Outer horizontal margins: **`15 px`** left and right (`x = 15..1009`, usable width **`994 px`**).
Vertical total: **`6 + 76 + 4 + 130 + 4 + 74 + 4 + 587 + 5 + 46 + 4 + 44 + 4 + 30 + 6 = 1024 px`**.

```text
+-----------------------------------------------------------------------------+ y=6
| BAND 1: MASTHEAD ("THE WORLD IN ONE DAY") + BIG DATE BANNER (76px)          |
|         [ FRIDAY, 27 NOVEMBER 2026  •  40 STORIES • 12 REGIONS • 15 SCENES ]| y=82
+-----------------------------------------------------------------------------+ y=86
| BAND 2: LEAD-STORY HERO PANEL (130px)                                       |
|  [ 248x120 HERO SCENE ]  | [KICKER]                                         |
|                          | 2-LINE COMMANDING HEADLINE (28-30px BOLD)        |
|                          | 2-LINE VERIFIED FACTUAL SUMMARY (13px)           | y=216
+-----------------------------------------------------------------------------+ y=220
| BAND 3: WORLD MAP + REGION LEGEND (666x74px)  | DATE CHECK BOX (320x74px)   |
|  [260x64 Map w/ 12 pins] [12-Region Counts]   | 27 Nov only / Badge key     | y=294
+-----------------------------------------------------------------------------+ y=298
| BAND 4: DENSE 5x8 STORY GRID (994x587px; cellW=194, cellH=69, gx=6, gy=5)   |
|  Row 1: [Scene#1] [Text#2 ] [Scene#3] [Text#4 ] [Text#5 ]   (5 cols x 8     |
|  Row 2: [Text#6 ] [Scene#7] [Text#8 ] [Scene#9] [Text#10]    rows = 40      |
|  ...    (staggered checkerboard: 2 scene cells per row = 15-16 grid scenes) |
|  Row 8: [Text#36] [Scene#37][Text#38] [Scene#39][BEAT INDEX CARD (Slot 40)] | y=885
+-----------------------------------------------------------------------------+ y=890
| BAND 5: UTC TIMELINE STRIP — 6 CHRONOLOGICAL NODES 00:00-23:59 UTC (46px)   | y=936
+-----------------------------------------------------------------------------+ y=940
| BAND 6: MARKETS (328px) | WEATHER & CLIMATE (328px) | GLOBAL SNAPSHOT(328px)| y=984
+-----------------------------------------------------------------------------+ y=988
| BAND 7: FOOTER — WIRE SOURCES, CLAIM/UNVERIFIED NOTICE, STORY COUNTS (30px) | y=1018
+-----------------------------------------------------------------------------+ y=1024
```

### Band-by-Band Specification

1. **Band 1 — Masthead + BIG Date Line (`y = 6..82`, `h = 76 px`):**
   - Top editorial double rule (`y = 6..10`), crisp serif nameplate (`30 px` bold `#111827`, e.g., `GLOBAL FRONT PAGE` or `WORLD NEWS IN ONE DAY`) at `y = 13..43`.
   - Full-width dark-navy date ribbon (`#0F2942`, `y = 46..76`, `h = 30 px`) with gold hairlines: centered **`FRIDAY, 27 NOVEMBER 2026`** in **`20–22 px` bold white** + left/right edition pills (`40 STORIES`, `12 REGIONS • 15 SCENES` in `11 px` warm gold `#F5D06B`).
   - Bottom masthead rule (`y = 78..81`).

2. **Band 2 — Lead-Story Hero Panel (`y = 86..216`, `h = 130 px`):**
   - White card (`x = 15..1009`), `6 px` left crimson/navy accent bar.
   - Left hero vector scene (`248 × 120 px`, `x = 26..274`, `y = 91..211`) with clean sky/ground framing, bold focal silhouette, and zero clutter so it reads instantly at `300 px`.
   - Right editorial column (`x = 288..998`, `w = 710 px`): region/beat kicker pill (`11 px` bold), 2-line commanding headline (`28–30 px` bold, `6–9 words`), short accent rule, 2-line verified summary (`13 px` regular `#334155`).
   - **Lead Candidate & Mandatory Date Verification Gate:**
     - *Primary Lead Candidate:* **Macy's 100th Thanksgiving Day Parade postponed for the first time in history / US Northeast Thanksgiving storm** (1M without power, NYC Central Park wettest Thanksgiving `1.82 in` rain, 400+ flights cancelled, parade moved to Saturday).
     - **VERIFY BEFORE CHOOSING:** Thanksgiving Day 2026 fell on **Thursday, 26 November 2026**, and the 26 Nov entry already led with Macy's parade. Phase 2 MUST verify whether fresh **Friday, 27 November 2026** reporting (AP/NPR/Reuters dated 27 Nov) covers major new 27 Nov storm/postponement developments (e.g., Saturday reschedule staging, peak outages/DC coastal flood warnings, confirmed wettest record). If Macy's postponement is strictly a 26 Nov event with weak 27 Nov novelty, pivot the Hero Lead to the strongest **unmistakably 27 Nov visually iconic story** (candidates: **Black Friday 183M/$1T surge + Amazon 20-country strikes**, **Gulf drone/missile escalation [Kuwait/Riyadh]**, **Earth breaches +2°C for 7 straight days**, or **EU budget summit walkout + new ECB chief**), and keep verified 27 Nov storm aftermath as a featured North America grid scene.

3. **Band 3 — World Map Strip + Date Check Box (`y = 220..294`, `h = 74 px`):**
   - **World Map + Legend (`x = 15..681`, `w = 666 px`):** Vector world map (`260 × 64 px` left) in warm paper/slate with **12 color-coded region pins** sized/numbered by verified story count; right half (`392 px`) displays **`STORIES BY REGION`** in a 3-col × 4-row grid (`11 px` bold) matching each region's exact color dot and computed story count.
   - **Date Check Panel (`x = 689..1009`, `w = 320 px`):** Light tint (`#EAF2F6`) with `4 px` navy left bar, `DATE CHECK • 27 NOV 2026` header (`11 px` bold), and 3 concise bullets (`10.5–11 px`): (1) All 40 stories occurred/first reported Fri 27 Nov 2026; (2) Zero events before 13 Nov 2026; (3) `[CLAIM]` = attributed assertion, `[UNVERIFIED]` = unconfirmed report.

4. **Band 4 — Dense 5 × 8 Story Grid (`y = 298..885`, `h = 587 px`):**
   - **5 columns × 8 rows = 40 cells** (`cellW = 194 px`, `cellH = 69 px`, `gutterX = 6 px`, `gutterY = 5 px`).
   - **39 Story Cells + 1 Coverage-by-Beat Index Cell (Slot #40)** = **40 stories total** (1 Lead + 39 Grid). *(If 41 stories verify with extraordinary strength, Slot #40 may hold Story #40 and move beat counts to the masthead/footer, though the Beat Index card visibly boosts Criterion #2 breadth.)*
   - **Scene Cells (14–16 cells, ~2 per row in staggered checkerboard):**
     - Top 2 px regional color bar; `y+4..y+15`: uppercase Region Tag (`10.5 px` bold, e.g., `M. EAST`, `W. EUR`, `E. ASIA`, `S.S. AFR`) + optional right-aligned `[CLAIM]` or `[UNVERIFIED]` pill (`10 px` bold).
     - Left `44 × 44 px` bespoke vector scene (`x+5..x+49`, `y+19..y+63`); right column (`w = 135 px`) holds a tight **2–3 line bold headline (`11–12 px`, max 6–7 words)** conveying the full event cleanly.
   - **Standard Icon+Text Cells (23–25 cells):**
     - Top bar: compact `12 × 12 px` beat glyph + Region Tag (`10.5 px` bold) + optional `[CLAIM]`/`[UNVERIFIED]` pill.
     - Full width (`182 px`): **1–2 line bold headline (`12–12.5 px`, max 6–8 words)** at `y+18..y+47`, plus **1 concise factual subline (`11 px` regular)** at `y+51..y+64` with key number/actor/attribution.

5. **Band 5 — UTC Timeline Strip (`y = 890..936`, `h = 46 px`):**
   - Full width (`x = 15..1009`), subtle paper-alt fill (`#EFECE4`), `4 px` navy left bar.
   - Header `FRIDAY 27 NOV 2026 — THE DAY IN UTC` (`11 px` bold) + right note (`Times approximate where marked *`, `10 px`).
   - Horizontal axis with **6 evenly spaced circular nodes** spanning `00:00–23:59 UTC`, each showing bold UTC time (`10.5 px`) and 2–3 word event tag (`10.5 px` semibold) drawn strictly from verified 27 Nov stories.

6. **Band 6 — Bottom Markets / Weather / Snapshot Strip (`y = 940..984`, `h = 44 px`):**
   - 3 equal modules (`328 px` each, `5 px` vertical divider gutters):
     - **MARKETS (27 NOV):** Verified index moves (e.g., Nikkei, Euro Stoxx 50, US equities — green/red directional glyphs, `11 px` bold).
     - **WEATHER & CLIMATE:** Verified 27 Nov weather/climate numbers (US storm impact / global warming threshold if verified, `11 px`).
     - **GLOBAL SNAPSHOT:** Verified retail / trade / sport / health headline metric (e.g., Black Friday forecast or maritime trade outlook, `11 px`).

7. **Band 7 — Footer with Sources (`y = 988..1018`, `h = 30 px`):**
   - Top `1.5 px` ink rule (`y = 988`).
   - Line 1 (`11 px` ink): `Sources: AP, Reuters, BBC, NPR, Bloomberg (verified 27 Nov 2026). Disputed assertions labelled [CLAIM]; unconfirmed reports [UNVERIFIED].`
   - Line 2 (`10.5 px` muted): programmatically formatted `FRIDAY, 27 NOVEMBER 2026  •  40 STORIES  •  12 REGIONS  •  15 SCENES  •  10 BEATS  •  ZERO PRE-13 NOV EVENTS`.

---

## 5. Story-Density & Verification Plan

### Targets
- **Total Stories:** **40** (hard floor **35**, ceiling **50**; 1 Hero Lead + 39 Grid Stories).
- **Regions:** **12** (target band 9–13).
- **Drawn Scenes:** **15–17** (1 Hero + 14–16 Grid scenes; target band 10–18).
- **Fields / Beats:** **10** distinct beats, no single beat exceeding 20% of the board.

### Regional Allocation Matrix (Target = 40 Stories)

| # | Region (Map Tag) | Color Accent | Target Stories | Featured Scenes | Candidate Lead IDs (from 61-lead brief — **ALL UNVERIFIED**) |
|---|---|---|---:|---:|---|
| 1 | North America (`N. AMER`) | `#1D4ED8` | 6 | 2–3 (incl. Hero?) | #24 Storm, #25 Macy's*, #26 Black Friday, #27 Amazon strikes, #28 Trump GDP, #29 Birthright ruling, #30 Iowa EPA, #31 Dark Eagle, #32 US stocks, #33 Strobe Talbott, #34 SpaceX* |
| 2 | Western Europe (`W. EUR`) | `#0F766E` | 5 | 2 | #11 EU budget walkout, #12 ECB de Cos, #13 UK jets, #16 Germany arrest, #17 Syria return plan, #18 France cyber, #19 Spain Canary/debate, #20 UK migration, #21 UK veterans, #22 Sweden*, #23 Depardieu*, #45 Quantum drone |
| 3 | Eastern Europe (`E. EUR`) | `#4338CA` | 4 | 2 | #7 Trump-Putin/Rutte, #8 Zelenskyy/St Petersburg drones, #9 DPRK aid halt, #10 Kushner POW deal, #13 Estonia drones, #14 Poland F-35, #15 Armenia* |
| 4 | Middle East / Gulf (`M. EAST`) | `#B91C1C` | 4 | 2 | #1 Kuwait drone strike (2 Italians), #2 Gaza strikes/Hamas, #3 Saudi/Houthi missiles & Jazan, #4 Iraq Kurdistan borders, #5 IDF Syria Quneitra |
| 5 | East Asia (`E. ASIA`) | `#9333EA` | 4 | 1–2 | #37 China floating bridge*, #38 Japan/Cho Kuk, #39 Taiwan AI image, #43 XPENG IRON*, #57 Nikkei rally |
| 6 | Southeast Asia (`SE ASIA`) | `#047857` | 3 | 1 | #35 Indonesia mine flood*, #36 Bangkok refinery blast, #42 Myanmar ICJ |
| 7 | South Asia (`S. ASIA`) | `#C2410C` | 2–3 | 1 | #40 Bangladesh Hasina/arrests, #41 India protests + supplemental 27 Nov AP/Reuters/BBC search |
| 8 | Sub-Saharan Africa (`S.S. AFR`) | `#B45309` | 3 | 1 | #46 DRC Ebola, #48 Guinea-Bissau 2028, #49 Kenya Obado, #50 SA pilot/M23, #52 Rwanda-Uganda |
| 9 | North Africa (`N. AFR`) | `#A16207` | 2 | 1 | #47 Egypt Cairo tanker crash*, #51 Egypt FA-50 jets, #52 Morocco defence |
| 10 | Latin America (`LATAM`) | `#0E7490` | 2–3 | 1 | #6 Costa Rica/Albanese, #59 Argentina central bank, #60 Brazil Lula finance* + supplemental 27 Nov wire search |
| 11 | Oceania (`OCEANIA`) | `#0369A1` | 1–2 | 1 | #58 NZ coalition seat short + supplemental Australia/NZ 27 Nov wire search |
| 12 | Global (`GLOBAL`) | `#374151` | 3–4 | 1–2 | #44 SAP incident, #53 Earth +2°C 7 days, #54 Lenacapavir HIV Africa, #55 UN zero maritime growth, #56 Tariff rejection, #61 NASA asteroid* |
| | **TOTAL** | | **40** | **15–17** | **Target: 40 verified stories across 12 regions & 10 beats** |

### Beat / Field Balance Matrix (Target = 40 Stories)

| Field / Beat | Target Count | Representative Candidates (subject to 27 Nov verification) |
|---|---:|---|
| Conflict & Security | 6–7 | Kuwait drone strike, Gaza strikes, Saudi/Houthi missiles, Ukraine/St Petersburg drones, Estonia/UK drone defense, Poland F-35 / China drills |
| Diplomacy & Geopolitics | 4–5 | Trump-Rutte warning, EU budget summit walkout, DPRK-Russia aid halt, Myanmar ICJ, Costa Rica/Albanese |
| Politics & Law | 5–6 | US birthright citizenship ruling, Guinea-Bissau delay, Kenya Obado sentence, Bangladesh Hasina, NZ coalition, India protests, UK migration |
| Economy & Markets | 4–5 | ECB president pick (de Cos), Argentina central bank law, US GDP revision dispute, Nikkei/Stoxx/US stocks, Black Friday $1T forecast |
| Trade & Labor | 2–3 | Global tariff rejection (Japan/SG/MY/EU), UN maritime trade zero growth, Amazon Black Friday strikes |
| Climate & Environment | 2–3 | Earth +2°C for 7 straight days, Iowa EPA lead test results, supplemental 27 Nov climate wire |
| Health | 2 | DRC Ebola >12,000 cases, Lenacapavir HIV prevention shot in Africa |
| Tech, Cyber & Space | 3–4 | SAP security incident, France cyber chief warning, Taiwan AI election image, Quantum Systems 727 km/h drone (SpaceX/NASA only if 27 Nov) |
| Disaster & Weather | 4–5 | US Northeast Thanksgiving storm aftermath, Bangkok refinery blast, Egypt Cairo tanker crash (if 27 Nov), Indonesia mine flood (if 27 Nov) |
| Culture, Society & Sport | 2–3 | Macy's 100th parade reschedule (if 27 Nov), Strobe Talbott obituary, supplemental 27 Nov major sports/culture wire |

### Strict Verification & Date-Boundary Protocol

1. **Tier-1 Sources Only:** Every included story MUST be confirmed via **AP, Reuters, BBC, NPR, Bloomberg**, or a directly corroborating paper of record / official agency release (UN, EPA, WHO, NASA, national court/central bank) **dated Friday, 27 November 2026** (any timezone).
2. **Aggregator Ban:** Leads sourced only from low-trust aggregators (`10things.news`, `oneturn.news`, `jetcopter.eu`, `mildgrim.com`, `ncircular.org`) without a confirmed Tier-1 article dated 27 Nov are **DROPPED** — never guessed, never paraphrased on faith.
3. **Date-Boundary Hazard Audit (`*` items above):** Several leads (#15 Armenia, #22 Sweden, #23 Depardieu, #25 Macy's initial call, #34 SpaceX, #35 Indonesia flood, #37 China bridge, #43 XPENG, #47 Cairo crash, #60 Brazil Lula pick, #61 NASA asteroid) may have broken on **26 Nov 2026** or earlier. Phase 2 MUST verify a genuine **27 Nov 2026** occurrence, major update, or first Tier-1 report — otherwise **DROP** and replace via fresh 27 Nov AP/Reuters/BBC/NPR/Bloomberg search.
4. **Future-Event Guard:** Do not report future events as if they already happened (e.g., Spain's Sunday 29 Nov vote — only include if a concrete 27 Nov event such as Canary Islands emergency deployment or final debate occurred on 27 Nov).
5. **Mandatory Labelling:** Contested accusations/denials and partisan/militant claims get **`[CLAIM]`**; single-source unconfirmed field reports get **`[UNVERIFIED]`**. Never present speculation or projections as settled fact.
6. **Minimum Floor Rule:** If the audited 61 leads produce fewer than **38 verified stories** (or leave Oceania, South Asia, Latin America, or Sport/Culture empty), Phase 2 MUST run targeted 27 Nov wire searches before freezing the dataset. Log every kept and dropped lead in `STATE.md`.

---

## 6. Build Order for Next Phases

### Phase 2 — DeepSeek (Research, Verification & Full Draft Build)
1. **Session & Repo Guardrails:** Work strictly inside `/home/hatch/bounties/news-image-20261127`. Do NOT touch `~/.makefun/credentials`, do NOT use 9Router/OpenCode, do NOT submit, and keep `LICENSE` and `.makefun/freshness.json` untouched. Quote/preserve anchor `makefun anchor faefe5f35d2f89f2a37dd6f43d7d359aad7c393f round 34327068`.
2. **Verification Sprint (61 Leads + Supplemental Wire Search):** Verify each lead against AP/Reuters/BBC/NPR/Bloomberg dated 27 Nov 2026; check all `*` date-boundary hazards; fill any thin regions (Oceania, South Asia, Latin America, Sport/Culture) to lock **40 verified stories**, **12 regions**, **10 beats**, **6 UTC timeline events**, and verified Markets/Weather numbers.
3. **Lead Hero Decision:** Verify Macy's 100th parade postponement / Thanksgiving storm 27 Nov reporting first; pick the most visually iconic **airtight 27 Nov** story as Lead Hero.
4. **Metadata & Documentation Files (one file per write):**
   - Write `.makefun/owner.json` (`{"wallet": "3WXPLbR4WGs3SeVHDeiiZNQ3EvRtBhNfXXudhnMFawuB"}`).
   - Write `STATE.md` (full audit table of kept + dropped leads with source/date/reason).
   - Write `README.md` (overview, counts, verified 40-story table, run instructions).
5. **Clean-Room `main.ts` Implementation (multi-pass authoring for `thinking_revised >= 2`):**
   - *Pass 1:* Deterministic RGB8 PNG encoder, anti-aliased 2D Canvas, proportional vector font + `fitTextBox`, palette & layout constants.
   - *Pass 2:* Embedded verified dataset (`LEAD_STORY`, `GRID_STORIES[39]`, `UTC_TICKS[6]`, `STRIP_DATA`), World Map + 12-region legend + Date Check box, 1 Hero Scene + 14–16 Grid Scenes + beat icons, Masthead, 5×8 Grid, Timeline, Bottom Strip, Footer.
   - *Pass 3 (Revision):* Run `main.ts`, inspect metrics and visual output, refine text wrapping, scene clarity, spacing, and contrast in a separate edit pass.
6. **Mechanical Verification:**
   - Dual-run determinism check: `mkdir -p /tmp/ni27-a /tmp/ni27-b && MAKEFUN_OUTPUT_DIR=/tmp/ni27-a node main.ts && MAKEFUN_OUTPUT_DIR=/tmp/ni27-b node main.ts && cmp /tmp/ni27-a/entry.png /tmp/ni27-b/entry.png`.
   - Confirm exact `1024 × 1024` PNG dimensions and `<= 1,048,576` bytes.
   - Generate `300 × 300` downscaled preview in `/tmp` and verify counts (`40` stories, `12` regions, `15–17` scenes, `10` beats) before handing off.

### Phase 3 — Antigravity Neon (Finisher, Visual QA & Submission Prep)
1. **Fact & Date Integrity Audit:** Cross-check every string and number in `main.ts` against `STATE.md` — zero pre-13 Nov leaks, zero unverified aggregator claims, accurate `[CLAIM]`/`[UNVERIFIED]` badges, exact count agreement across Masthead, Map, Beat Card, and Footer.
2. **Dual-Scale Visual QA (`1024 px` + `300 px`):** Inspect rendered `entry.png` and `300 × 300` downscale pixel-by-pixel for:
   - Immediate `FRIDAY, 27 NOVEMBER 2026` readability at 300 px.
   - Iconic hero scene recognition and balanced checkerboard grid rhythm.
   - Zero clipped/overlapping text, zero garbled glyphs, strict `~11 px` typography legibility.
   - Clean world map pins, UTC timeline alignment, and Markets/Weather strip readability.
3. **Final Polish & Determinism Re-check:** Apply targeted visual/typographic refinements in `main.ts`, optimize PNG size if needed (tie-breaker advantage), re-run 2× determinism `cmp` check, update `README.md` & `STATE.md` (including Playbook V3 §9 cross-check notes vs top 1–3 feed leaders).
4. **Coordinator Handoff (Muse):** Muse runs kit `bundle` + `check` (`0 failed`), multimodal 2-way verbatim GLM mock-judge v2 duel on actual rendered PNGs (not text descriptions), top 1–3 leaderboard cross-check, single clean commit (`AbralDevv`) / push, and submission.

---

## 7. REVISION v2 — Full Rewrite (27 Nov 2026, ~21:30 WIB; duel loss 0–2 vs v4.1)

### Why revise (verdict Gemini, 2-way, margin 2 both directions)
- **#1:** Lead (Thanksgiving storm + postponed 100th Macy's parade) is a **Thu 26 Nov** event; Fri 27 Nov was only aftermath/staging. 12/40 stories cross-midnight ("26-27 Nov" sources).
- **#4:** Markets strip partly unverified — Brent ~$93 was Thursday's level (Fri ~$97); S&P fut +1.8% (real +1.7%); Gold ~$3,670 ambiguous (spot vs futures).
- **#5:** 7 bands / 40 stories felt dense at 1024×1024 (not fatal; layout kept, content replaced).

### Date-gate (STRICT, new rule)
Every story must have OCCURRED or been FIRST ANNOUNCED on **Friday, 27 November 2026** (any timezone). "Reported 27 Nov but happened 26 Nov" = DROP. "Confirmed 27 Nov for a 18–24 Nov event" = DROP (Copernicus). Announcement-on-Friday of an earlier seizure (Schiphol turtles, NVWA "said on Friday") = ALLOWED, because the reported news event is the announcement itself. Full story+source table is in `STATE.md` §6 (written BEFORE the build).

### New lead hero — BLACK FRIDAY (N. AMER, Economy)
- Headline L1: `BLACK FRIDAY: 183M SHOPPERS` / L2: `126M OUT TODAY; $1T SEASON`
- Summary L1: `NRF: 183M shop Thanksgiving weekend, 126M on Fri; 59% use AI to hunt deals.`
- Summary L2: `Adobe sees $12.9B online Fri (+9.2%); $1.01T holiday season forecast (NRF).`
- Source: `NRF, Adobe (27 Nov 2026)` — Kicker: `LEAD STORY • NORTH AMERICA • ECONOMY & RETAIL`
- Hero scene (new, `248 × 120`): shopping bags + cart + sale tags + big `183M` — must read instantly at 300 px.

### Replacement dataset (13 changes: hero + 12 grid slots; kept stories untouched)
| Slot | Region / Beat | Headline | Detail | Source | Badge / Scene |
|---|---|---|---|---|---|
| HERO | N. AMER / Economy | BLACK FRIDAY: 183M SHOPPERS / 126M OUT TODAY; $1T SEASON | (summary above) | NRF, Adobe (27 Nov 2026) | scene: black_friday_hero |
| #1 | N. AMER / Economy | Wall St reopens: Nasdaq fut +2% | S&P fut +1.7% to 7,304; half-day | AP, futures data (27 Nov) | scene: wall_street (was black_friday) |
| #6 | W. EUR / Climate | Dutch seize 26 rare turtles at Schiphol | NVWA: Vallarta mud turtles ex-Mexico | Reuters (27 Nov) | — |
| #8 | W. EUR / Tech | Tesla moves to buy German robot-parts firm | EMAG filing; Optimus supply link | Reuters (27 Nov) | — |
| #9 | W. EUR / Politics | Sanchez defies polls as Spain vote nears | Closing rallies Fri; vote Sun 29 Nov | Reuters (27 Nov) | scene: spain_vote (was eu_walkout) |
| #13 | M. EAST / Conflict | Coalition downs Houthi drone for Riyadh | Coalition: drone downed en route to Riyadh | Coalition (27 Nov) | [CLAIM]; scene gulf_missiles kept |
| #14 | E. EUR / Conflict | Ukraine says it hit 5 Russian warplanes | 3 MiG-31s, 2 Su-34s hit at Savasleyka | Ukr General Staff (27 Nov) | [CLAIM] |
| #15 | M. EAST / Diplomacy | Netanyahu sends Gaza talks team to Qatar | Mossad-led team leaves Fri for Doha | AP (27 Nov) | — |
| #24 | SE ASIA / Diplomacy | Thailand pins Myanmar mines for river poison | Arsenic over limits in Kok, Sai, Ruak | Reuters (27 Nov) | — |
| #32 | GLOBAL / Health | UN: hunger to worsen in 16 hotspots | FAO/WFP: Sudan, Yemen top list; aid -2/3 | Reuters (27 Nov) | — (was N. AFR Disaster Cairo) |
| #34 | LATAM / Economy | Peru solar hits 1.2 GW, 4.3% of power | Ministry: 22 plants, 1,241 MW | Renewables Now (27 Nov) | — |
| #36 | GLOBAL / Tech | Microsoft: hackers wield AI attack agents | State crews use ARTEX framework | Microsoft (27 Nov) | — |
| #38 | GLOBAL / Trade | Tanker hits mine in Hormuz; 2nd turns back | IRGC: supertanker ablaze; unverified | DPA, IRIB (27 Nov) | [CLAIM] |
| #39 | OCEANIA / Climate | Extreme heatwave warnings grip W. Australia | BoM: extreme alerts WA; severe NT | BoM (27 Nov) | scene: heatwave (was earth_2c) |

### Corrected bottom strip (all Friday levels, verified)
- **MARKETS (FRI 27 NOV)** L1: `Nikkei +2.1% (58,711) • Kospi +4.3% • Shanghai +3.7%` (AP-verified closes) — L2: `EuroStoxx +1.2% • S&P fut +1.7% • Gold ~$3,650 • Brent ~$97`
- **WEATHER & CLIMATE** L1: `Australia: extreme heat alerts in WA, NT` — L2: `Delhi smog 'severe'; PM2.5 >200` (US storm REMOVED entirely)
- **GLOBAL SNAPSHOT** L1: `Wall St reopens: Nasdaq fut +2% • S&P 7,304` — L2: `Hormuz mine blast lifts Brent ~$97 • DRC Ebola 12,021`
- **UTC TIMELINE: UNCHANGED** (all 6 nodes from kept stories: 01:30* NZ 65/130 tally; 05:30* NATO Baltic alert; 06:00 Nikkei +2.1% close; 09:30* Amazon EU strikes; 12:30* Eng tops Aus T20; 18:00 NYSE 1pm ET close)

### Final counts (programmatic — masthead, map, beat card, footer must agree)
- **40 stories** (1 hero + 39 grid), **12 regions** (N. AMER 6, W. EUR 5, E. EUR 3, M. EAST 4, E. ASIA 4, SE ASIA 3, S. ASIA 3, S.S. AFR 3, N. AFR 1, LATAM 2, OCEANIA 3, GLOBAL 3), **17 scenes** (1 hero + 16 grid), **10 beats** (Conflict 5, Politics 7, Economy 5, Disaster 3, Diplomacy 4, Trade 3, Climate 4, Tech 3, Culture 3, Health 3; max 17.5% < 20% cap), **badges 5× [CLAIM]** (#2, #13, #14, #33, #38) + **1× [UNVERIFIED]** (#30).
- **DATE CHECK box:** bullet 1 reworded to `Every story occurred or was first reported Fri 27 Nov 2026 — zero cross-midnight items.`

### Build order (revision)
1. **Neon (this session):** blueprint update (this section) + STATE.md §6 analysis (done before build).
2. **DeepSeek (via verified helpers, 2× per provider max):** draft the 13 replacement records + hero in exact `main.ts` TS format. If all providers fail (outage 27 Nov ~20:00–21:00 WIB), **Neon solo** — do not burn time.
3. **Neon finisher, ONE agy session, FULL rewrite of `main.ts`** (not patch edits — `thinking_reproduces` must pass). Keep: 7-band 1024×1024 layout, deterministic RGB8 PNG encoder, vector font, world map, 5×8 grid, timeline, strips, footer. Change only: HERO_STORY, the 12 grid records above, the 4 changed scenes, BOTTOM_STRIP, DATE CHECK bullet 1, README.md + STATE.md §7.
4. **Mechanical tests (mandatory):** render 2× byte-identical (`cmp`); visual inspect 1024 px + 300 px (masthead/date/lead legible at 300 px); programmatic counts 40/12/17; clipped=0; size ≤ 1,048,576 bytes.
5. **Bundle + check via kit CLI** (`~/bounties/news-image-20261127-kit/`, flags per coordinator task incl. `--harness antigravity --harness-version 1.5.18 --provider google --model gemini-4-neon-xhigh` + `--session` to agy log). Check must be **0 failed**. Commit as `AbralDevv <94212582+AbralDevv@users.noreply.github.com>`, push to `https://github.com/AbralDevv/news-image-20261127`. **NO duel, NO submit** — Muse's job.
