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

---

## 8. REVISION v3 — Blueprint Revisi Ke-2

> **Author:** Antigravity Neon (Blueprint Architect) — **27 Nov 2026 (~21:45 WIB / 14:45 UTC)**  
> **Scope:** Blueprint-only redesign before any code build. Preserves Sections 1–7 history verbatim; supersedes the Revisi-1 (`e3de0643`) hero, layout, and dataset.

### 8.1 Analysis Before Build (Mandatory 3-Point Diagnosis)

#### (1) GAP — Why Revisi-1 (`e3de0643`) Lost 0–2 vs v4.1 and Trails Top 1–3 Winners
1. **Self-contradictory multi-day hero (Criteria #1, #3, #4):** Revisi-1's lead headline (`BLACK FRIDAY: 183M SHOPPERS / 126M OUT TODAY; $1T SEASON`) directly contradicted its own subline (`183M shop Thanksgiving weekend, 126M on Fri` and `$1.01T holiday season forecast`). Presenting a 5-day weekend survey total (`183M`) and a 2-month seasonal projection (`$1.01T`) as Friday facts violates Criterion #3 (*nothing self-contradictory*) and Criterion #4 (*without hype, or speculation shown as fact*).
2. **Garbled / left-clipped numbers in render (Criteria #3, #5):** The 21:36 WIB duel verdict read `"2.9B online"` instead of `"$12.9B online"` and `"season .01T"` instead of `"$1.01T"` — a clear failure pattern of leading `$1` characters disappearing or rendering illegibly. Two compounding vulnerabilities existed in `main.ts`: (a) the `248 × 120` hero scene crammed a 40-character telemetry line (`126M FRI • $12.9B ONLINE • $1.01T SEASON`) via raw `renderText` at `9.4 px` (`scaleX: 0.92`) with no width-fit assertion and tiny `$` + `1` stroke weight; and (b) unquoted shell/template strings carrying `$1` can silently strip `$1` if any build or preview script expands them.
3. **Uniform 5×8 spreadsheet layout vs. 12–0 Winner Architecture (Criteria #2, #3, #5):** Real top-3 images (`#1 @mang` 38 stories, `#2 @axzeesix` 36 stories, `#3 @alpha-zett "Honest Meridian"` — all 12–0, identical judge criteria to 1126) beat flat grids by pairing a commanding **"THE DAY IN NUMBERS" strip**, **3 BIG hero scenes** on top, ~10–14 small illustrated scenes, color-coded region pills + map with pins, UTC timeline, an explicit **DATE CHECK that NAMES excluded Thu 26 Nov events** (never a bare "zero" claim), and clear status badges (`OFFICIAL / CONFIRMED / REPORTED / CLAIM`). Note also that v4.1 ranked only `#17,609 / 25,527` in 1126 — beating v4.1 is a weak floor, not the target; Revisi-2 is engineered to beat the 12–0 top-3 pattern.
4. **Hidden 22–26 Nov date leaks caught in live audit of Revisi-1 (Criterion #1):** Live verification for Revisi-2 exposed **14 pre-27 Nov / unverified / multi-week items** still sitting inside Revisi-1 (`#2` Trump "fake GDP" Truth Social post = **26 Nov**; `#4` Judge Cooper birthright ruling = **25 Nov**; `#5` Iowa Army Ammunition Plant 5-ton lead blast = **25 Nov**; `#10` Spain Canary Islands 120 UME deployment = **26 Nov**; `#14` Ukraine Savasleyka 5 warplanes strike = **24–25 Nov**, announced **25 Nov**; `#15` Netanyahu Mossad Doha team = **unverified for 27 Nov**; `#16` Iraq closes al-Waleed & Pshta Kurdistan borders = **26 Nov**; `#18` USTR Section 301 announcement = **25 Nov**; `#20` HK Tai Po 1st anniversary = **26 Nov**; `#21` China Dacheng Bay barge bridge drills = **1 Nov – mid-Nov**; `#22` Indonesia Bogor mine flood = **23 Nov**; `#23` Thailand Bangchak refinery blast & 4-unit shutdown order = **26 Nov**; `#30` South Africa pilot crash in DRC = **22 Nov**; `#34` Peru solar = **19–27 Nov**). Every one of these 14 grid slots (plus the `183M/$1T` hero) is purged in Revisi-2.

#### (2) IMPROVE — Concrete Project Fixes for Revisi-2
1. **Clean Friday-Only Lead Hero inside a 3-BIG-Hero Triptych:** Replace the single `183M/$1T` hero with **3 co-equal BIG hero panels** spanning 3 continents and 3 beats, led by **Hero 1: `BLACK FRIDAY: 126M SHOP TODAY`** (strictly Friday-only NRF `126M` + Adobe `$12.9B` online est., purging `183M` and `$1.01T` from the entire canvas), flanked by **Hero 2: `45 DRONES HIT ST. PETERSBURG`** (overnight Fri 27 Nov drone swarm halting Pulkovo Airport & hitting Tula plant) and **Hero 3: `UN: 16 HUNGER HOTSPOTS WORSEN`** (FAO/WFP report released Fri 27 Nov).
2. **Dedicated 6-Tile "THE DAY IN NUMBERS" Strip:** Six bold, live-verified Friday-only numbers (`126M`, `$12.9B`, `45`, `+4.3%`, `65/130`, `16`) in spacious `161 × 44 px` cards with `>= 12 px` inner padding and strict 6-character caps so zero digits ever clip or blur.
3. **Winner-Grade Broadsheet Hierarchy (`1024 × 1024`):** Replace the flat 5×8 spreadsheet with 9 distinct visual bands: Masthead + Date Ribbon + **3-Story Strapline** → **6-Tile Numbers Strip** → **3 BIG Hero Scenes (`316 × 92 px` art each)** → **World Map + 12 Region Pills + Named-Exclusion `DATE CHECK`** → **Featured Illustrated Gallery (14 small scenes + 10-Beat Coverage Card)** → **4-Column Global Wire Briefs (23 crisp wide cards + Status Badge Tally Card)** → **UTC Timeline** → **Markets / Weather / Snapshot Strip** → **Footer**.
4. **Full Epistemic Status Badges on Every Story:** Standardize all 40 stories on **`OFFICIAL`**, **`CONFIRMED`**, **`REPORTED`**, and **`CLAIM`** pills (16 / 11 / 10 / 3; zero unverified rumors).
5. **Strict Friday-Only 40-Story Sweep:** Replace all 14 pre-27 Nov / unverified / multi-week revisi-1 grid slots (plus the `183M/$1T` hero) with live-verified **Friday, 27 November 2026** Tier-1 stories across all **12 regions** (every region `>= 2` stories, zero 1-story regions) and all **10 beats** (every beat `>= 2`, max `15.0% < 20%` cap).

#### (3) CHANGE HOW WE BUILD — Build Process Reforms
1. **Verify-First, Freeze-Before-Code Rule:** Every number, headline, date, and source is live-verified against Tier-1 outlets and logged in `BLUEPRINT.md` §8 and `STATE.md` §8 BEFORE DeepSeek or Neon writes `main.ts`. Zero carryover of revisi-1 stories without date re-verification.
2. **Ban Multi-Day / Seasonal Projections from Headlines & Number Tiles:** Weekend totals (`183M`) and Nov–Dec season forecasts (`$1.01T`) are prohibited anywhere on the canvas. Every Friday survey/estimate (`126M`, `$12.9B`) must explicitly carry `est.` / source attribution (`NRF`, `Adobe`) and a `REPORTED` badge.
3. **Programmatic Box-Safety & `$`-Safe Authoring:** Never emit `main.ts` through unquoted bash heredocs (use file-write tools or single-quoted `'EOF'` to eliminate shell `$1` stripping). Every text draw — including inside scenes and number tiles — MUST go through width-checked `fitBoxText` or a strict `assertFits()` wrapper that increments `clippedBoxes` on overflow (`clipped=0` required). Improve `$` glyph legibility (`adv: 0.66`, stronger S-curve + vertical bar, minimum `18 px` inside number tiles).
4. **Mandatory Render-Number Audit Gate:** Builder and finisher MUST inspect the rendered `1024 × 1024` PNG and `300 × 300` preview and read **every single rendered number character-by-character** against `STATE.md` §8 before handoff to Muse.

---

### 8.2 Lead Decision (Live-Verified Tier-1 Justification)

- **DECISION:** **Option (b) — `"BLACK FRIDAY: 126M SHOP TODAY"`** as Primary Lead Hero (**Hero 1**), paired inside a **3-BIG-Hero Triptych** with two hard-news Friday-only co-heroes: **Hero 2 (`45 DRONES HIT ST. PETERSBURG`)** and **Hero 3 (`UN: 16 HUNGER HOTSPOTS WORSEN`)**.
- **Why Option (a) Kuwait / Gaza Hard-News Leads Were Rejected (Live Verification Proof):**
  - **Kuwait drone strike (2 Italian Rheinmetall technicians killed):** Live verification against CNN, The Defense Post, Anadolu Agency, and The Hindu confirmed the drone strike and both fatalities occurred on **Thursday, 26 November 2026** (already dropped in `STATE.md` §5). Iranian FM Abbas Araghchi's phone denial followed overnight 26–27 Nov; leading with a denial of a Thursday strike risks immediate Criterion #1 failure. Excluded by name in `DATE CHECK`.
  - **Gaza 10 Palestinians killed:** Live verification against AP, Al Arabiya, Times of Israel, and New Indian Express confirmed the strikes killing 10 Palestinians (including Hamas deputy education minister Khaled Abu Nada in Deir al-Balah) occurred **overnight into Thursday, 26 November 2026** — NOT Friday 27 Nov. Excluded by name in `DATE CHECK`. (Friday's separate Rimal apartment strike injuring civilians is covered cleanly as a `REPORTED` Middle East grid brief, `#G24`.)
- **Why Option (b) `"126M SHOP TODAY"` + 2 Hard-News Co-Heroes Wins Criteria #1–#4:**
  - **Unmistakably Friday, 27 November 2026 (Criterion #1):** Black Friday falls strictly on the Friday after U.S. Thanksgiving (`27 Nov 2026`), giving the feedless AI judge an instant calendar anchor.
  - **Zero Contradiction & Zero Multi-Day Projections (Criteria #3 & #4):** `183M` (5-day weekend) and `$1.01T` (Nov–Dec season) are completely removed. Only Friday-specific NRF and Adobe figures appear, explicitly attributed as Friday estimates.
  - **Balanced Global Consequence (Criterion #2):** Flanking Black Friday with two co-equal hard-news heroes — Russia/Ukraine overnight St. Petersburg drone strike (`E. EUR`, Conflict) and the UN FAO/WFP 16 Hunger Hotspots release (`GLOBAL`, Health) — ensures U.S. retail never monopolizes the front page.

#### Exact Hero Numbers & Copy (Verbatim as Rendered in `entry.png`)

| Hero Card | Region / Beat / Badge | Exact Headline (Verbatim) | Exact Numbers Rendered | Exact Friday-Only Subline (Verbatim) | Live-Verified Tier-1 Source (Fri 27 Nov 2026) |
|---|---|---|---|---|---|
| **Hero 1 (Left)** | `N. AMER` • `Economy` • `[REPORTED]` | `BLACK FRIDAY: 126M SHOP TODAY` | `126M` (scene plaque + headline), `$12.9B` (scene tag + subline), `+9.2%` (subline) | `NRF est. 126M Fri shoppers; Adobe sees $12.9B online (+9.2%).` | **126M:** National Retail Federation (NRF) & Prosper Insights 2026 survey (`nrf.com`, Friday-specific planned shoppers). **$12.9B / +9.2%:** Adobe Analytics 2026 Black Friday online spending forecast (`adobe.com`, Friday-specific). |
| **Hero 2 (Center)** | `E. EUR` • `Conflict` • `[CONFIRMED]` | `45 DRONES HIT ST. PETERSBURG` | `45` (scene badge + headline) | `Fri AM swarm halts Pulkovo Airport, hits Tula rubber plant.` | **45 drones intercepted / Pulkovo halted / Tula Yefremov plant hit:** Leningrad Gov. Alexander Drozdenko via Meduza, RBC-UA, United24, Kyiv Post, AA (overnight/Fri AM 27 Nov 2026). |
| **Hero 3 (Right)** | `GLOBAL` • `Health` • `[OFFICIAL]` | `UN: 16 HUNGER HOTSPOTS WORSEN` | `16` (scene badge + headline) | `FAO/WFP Fri alert: Sudan, Yemen, Nigeria worst hit as aid drops.` | **16 global hunger hotspots:** UN FAO & WFP *Hunger Hotspots* report released Fri 27 Nov 2026 (`wfp.org`, `reliefweb.int`, Reuters, Washington Post). |

---

### 8.3 "THE DAY IN NUMBERS" Strip (Band 2 — 6 Friday-Only Big Numbers)

#### Live Verification of Prompt Candidates (Kept vs. Rejected)
- **`126M` Friday shoppers → KEPT (Tile 1):** Live-verified via NRF 2026 survey (`nrf.com`) as strictly **Black Friday (Fri 27 Nov)** planned shoppers (distinct from 182.7M 5-day weekend total). Labeled `NRF est.`.
- **`$12.9B` online Friday → KEPT (Tile 2):** Live-verified via Adobe Analytics 2026 (`adobe.com`) as strictly **Black Friday (Fri 27 Nov)** U.S. online spending forecast (`+9.2% YoY`). Labeled `Adobe Fri est.`.
- **`800,000` without power → EXCLUDED FROM STRIP (replaced by `45` St. Petersburg drones):** Live verification (`Washington Post`, `CBS News`, `PBS`, `PowerOutage.us`) proved `800,000–900,000+` was the **Thursday night (26 Nov)** peak outage count; lingering outages fell to **~660,000** by Friday morning. Keeping the Thu-onset storm out of the Numbers Strip prevents Criterion #1 confusion; Friday morning's `660K` grid restoration is carried faithfully in Grid Brief `#G17`.
- **`2 killed Kuwait` → DROPPED (26 Nov):** Live-verified via CNN, Defense Post, AA, The Hindu as occurring **Thu 26 Nov 2026**. Listed by name in `DATE CHECK` exclusions.
- **`10 Gaza` → DROPPED (26 Nov):** Live-verified via AP, Al Arabiya, Times of Israel as occurring **overnight into Thu 26 Nov 2026**. Listed by name in `DATE CHECK` exclusions.

#### Final 6 Verified Friday-Only Number Tiles

| Tile | Big Number (Exact) | Chars | Label L1 (Max 13 ch) | Sublabel L2 (Max 22 ch) | Accent / Region | Live-Verified Tier-1 Source (Fri 27 Nov 2026) |
|---:|---|---:|---|---|---|---|
| **1** | `126M` | 4 | `FRI SHOPPERS` | `US Black Fri (NRF est.)` | `#1D4ED8` (`N. AMER`) | NRF & Prosper Insights 2026 survey (`nrf.com`) |
| **2** | `$12.9B` | 6 | `ONLINE FRI` | `+9.2% (Adobe Fri est.)` | `#047857` (`N. AMER`) | Adobe Analytics 2026 Black Friday forecast (`adobe.com`) |
| **3** | `45` | 2 | `DRONES HIT` | `St. Petersburg Fri AM` | `#B91C1C` (`E. EUR`) | Gov. Drozdenko via Meduza, RBC-UA, AA (27 Nov) |
| **4** | `+4.3%` | 5 | `KOSPI SURGE` | `Nikkei +2.1% (58,711)` | `#9333EA` (`E. ASIA`) | AP, Bloomberg, Trading Economics (Fri 27 Nov close) |
| **5** | `65/130` | 6 | `NZ FINAL VOTE` | `1 seat short (NZ EC)` | `#0369A1` (`OCEANIA`) | NZ Electoral Commission, Guardian (Fri 27 Nov) |
| **6** | `16` | 2 | `HUNGER ZONES` | `UN FAO/WFP Fri alert` | `#C2410C` (`GLOBAL`) | UN FAO & WFP *Hunger Hotspots* report (Fri 27 Nov) |

#### Anti-Clipping Geometry Contract (Numbers Strip)
- Outer canvas left/right margin: **`14 px`** (`x = 14..1010`, `CONTENT_W = 996 px`).
- Tile dimensions: **6 equal tiles × `161 px` wide**, **`6 px` horizontal gutter** (`6 × 161 + 5 × 6 = 966 + 30 = 996 px`), height **`44 px`** (`y = 100..144`).
- **Mandatory inner safe padding:** `>= 12 px` left and right inside every tile (`usable inner text width = 137 px`), giving outer Tiles 1 & 6 **`>= 26 px` clearance from canvas edges**.
- **Character ceilings & font sizes:**
  - Big numeral: **hard max `6` characters**, centered at `x + 80.5`, `size: 18.5–19.5 px` bold (`weight: 1.95`, `scaleX: 1.0`, never condensed below `0.94`). At `6 chars × 0.62 × 19 px ≈ 71 px`, each numeral has **`>= 33 px` free margin on BOTH left and right sides** inside the `137 px` inner box.
  - Label L1: **hard max `13` characters**, `size: 9.2 px` bold uppercase.
  - Sublabel L2: **hard max `22` characters**, `size: 8.4 px` regular muted.
- Every tile string MUST render via `fitBoxText` with `clipped` tracked (`clipped=0` required).

---

### 8.4 Layout Structure (`1024 × 1024` Exact Pixel Architecture)

Outer horizontal margins: **`14 px`** left and right (`x = 14..1010`, **`CONTENT_W = 996 px`** — divides cleanly into 6, 5, 4, and 3 exact integer columns!).  
Vertical pixel sum: **`6 + 78 + 4 + 56 + 4 + 174 + 4 + 86 + 4 + 210 + 4 + 256 + 4 + 46 + 4 + 44 + 4 + 30 + 6 = 1024 px`**.

```text
+-------------------------------------------------------------------------------+ y=0..6 (6px pad)
| BAND 1: MASTHEAD ("THE WORLD IN ONE DAY") + NAVY DATE RIBBON + 3-STORY STRAP  | y=6..84 (78px)
|   [ FRIDAY, 27 NOVEMBER 2026  •  40 STORIES • 12 REGIONS • 17 SCENES ]        |
|   TOP 3: BLACK FRIDAY 126M SHOPPERS • 45 DRONES ST. PETE • UN 16 HUNGER ZONES |
+-------------------------------------------------------------------------------+ y=88 (4px gap)
| BAND 2: THE DAY IN NUMBERS — FRIDAY 27 NOV ONLY (6 tiles: 161x44px, gx=6)     | y=88..144 (56px)
|   [ 126M ]   [ $12.9B ]   [ 45 ]   [ +4.3% ]   [ 65/130 ]   [ 16 ]            |
+-------------------------------------------------------------------------------+ y=148 (4px gap)
| BAND 3: 3 BIG HERO SCENES — TRIPTYCH LEAD SHOWCASE (3 cards: 328x174px, gx=6) | y=148..322 (174px)
|  +--------------------+  +--------------------+  +--------------------+       |
|  | HERO 1 [REPORTED]  |  | HERO 2 [CONFIRMED] |  | HERO 3 [OFFICIAL]  |       |
|  | [316x92 BIG SCENE] |  | [316x92 BIG SCENE] |  | [316x92 BIG SCENE] |       |
|  | BLACK FRIDAY: 126M |  | 45 DRONES HIT ST.  |  | UN: 16 HUNGER      |       |
|  | SHOP TODAY (+$12.9)|  | PETERSBURG (TULA)  |  | HOTSPOTS WORSEN    |       |
|  +--------------------+  +--------------------+  +--------------------+       |
+-------------------------------------------------------------------------------+ y=326 (4px gap)
| BAND 4: MAP + 12 REGION PILLS (612x86px) | DATE CHECK: NAMED EXCLUSIONS (376) | y=326..412 (86px)
|  [224x76 Map+12 pins] [12 Region Pills]  | EXCLUDED (25-26 NOV): Macy's (26), |
|                                          | Kuwait (26), Gaza 10 (26), etc.    |
|                                          | Badges: OFFICIAL/CONF/RPT/CLAIM    |
+-------------------------------------------------------------------------------+ y=416 (4px gap)
| BAND 5: FEATURED ILLUSTRATED REPORTS (3 rows x 5 cols = 14 Scenes + BeatCard) | y=416..626 (210px)
|  cellW=196, cellH=63, gx=4, gy=4; each card has 42x42 scene + status badge    |
|  Slot 15 (r2,c4): COVERAGE BY BEAT (10) programmatic summary (max 15% < 20%)  |
+-------------------------------------------------------------------------------+ y=630 (4px gap)
| BAND 6: GLOBAL WIRE BRIEFS (6 rows x 4 cols = 23 Wide Briefs + Badge Tally)   | y=630..886 (256px)
|  cellW=246, cellH=38, gx=4, gy=3; 1-line bold head + 1-line fact + badge pill |
|  Slot 24 (r5,c3): STATUS BADGE AUDIT (16 OFF • 11 CONF • 10 RPT • 3 CLAIM)    |
+-------------------------------------------------------------------------------+ y=890 (4px gap)
| BAND 7: UTC TIMELINE — FRIDAY 27 NOV 2026 (6 chronological nodes 01:30-18:00) | y=890..936 (46px)
+-------------------------------------------------------------------------------+ y=940 (4px gap)
| BAND 8: MARKETS (328px) | WEATHER & ENERGY (328px) | GLOBAL SNAPSHOT (328px)  | y=940..984 (44px)
+-------------------------------------------------------------------------------+ y=988 (4px gap)
| BAND 9: FOOTER — VERIFIED TIER-1 SOURCES + PROGRAMMATIC TOTALS (996x30px)     | y=988..1018 (30px)
+-------------------------------------------------------------------------------+ y=1018..1024 (6px)
```

#### Exact Band-by-Band Pixel Specification

| Band | `y` Start–End | Height | Exact Geometry & Cell Sizes | Key Visual / Editorial Elements |
|---|---|---:|---|---|
| **Top Pad** | `0..6` | `6 px` | `1024 × 6` | Archival newsprint ground `#F6F3EC` |
| **Band 1** | `6..84` | `78 px` | `996 × 78` (`x=14..1010`) | `y=6..9` double ink rule; `y=11..35` serif `THE WORLD IN ONE DAY` (`24 px` bold) + side meta; `y=38..64` (`26 px`) navy date ribbon (`FRIDAY, 27 NOVEMBER 2026` in `19 px` bold white + gold totals); `y=66..84` (`18 px`) **3-Story Strapline** (`TOP 3 TODAY: BLACK FRIDAY 126M SHOPPERS • 45 DRONES HIT ST. PETERSBURG • UN WARNS 16 HUNGER HOTSPOTS`). |
| *Gap* | `84..88` | `4 px` | — | Clean editorial breathing gap |
| **Band 2** | `88..144` | `56 px` | Eyebrow `11 px` (`y=88..99`); 6 tiles **`161 × 44 px`**, `gx=6` (`y=100..144`) | **"THE DAY IN NUMBERS — FRIDAY 27 NOV ONLY"**: 6 Friday-only big numbers (`126M`, `$12.9B`, `45`, `+4.3%`, `65/130`, `16`), `>= 12 px` inner L/R padding, `18.5–19.5 px` bold numerals. |
| *Gap* | `144..148` | `4 px` | — | — |
| **Band 3** | `148..322` | `174 px` | 3 hero cards **`328 × 174 px`**, `gx=6` (`3×328 + 2×6 = 996`) | **3 BIG Hero Scenes**: Each card holds a `3 px` regional top bar, region tag + status pill (`REPORTED` / `CONFIRMED` / `OFFICIAL`), **`316 × 92 px` panoramic vector illustration** (high-contrast silhouettes readable at `300 px`), 2-line bold `13.5–15 px` headline, 1-line verified Friday fact (`9.6 px`), and source caption. |
| *Gap* | `322..326` | `4 px` | — | — |
| **Band 4** | `326..412` | `86 px` | Left **`612 × 86 px`** (`x=14..626`); `gap=8`; Right **`376 × 86 px`** (`x=634..1010`) | **Left:** Vector World Map (`224 × 76 px` with 12 numbered color pins) + **12 Color-Coded Region Pills** (`3 cols × 4 rows`, rounded pills with color dot + region name + programmatic count). **Right (`DATE CHECK • FRI 27 NOV ONLY`):** Explicitly lists excluded 25–26 Nov events BY NAME (`Macy's parade postponed (26 Nov)`, `Kuwait strike 2 killed (26 Nov)`, `Gaza strikes 10 killed (26 Nov)`, `Bangchak refinery blast (26 Nov)`, `Savasleyka strike (25 Nov)`), plus 4-pill Status Badge key (`OFFICIAL`, `CONFIRMED`, `REPORTED`, `CLAIM`). |
| *Gap* | `412..416` | `4 px` | — | — |
| **Band 5** | `416..626` | `210 px` | Eyebrow `10 px` (`y=416..426`); **3 rows × 5 cols** (`y=428..625`), **`196 × 63 px`**, `gx=4`, `gy=4` | **14 Illustrated Small-Scene Cards** (covering all 12 regions & all 10 beats; `42 × 42 px` scene left + `139 px` text col right + region tag + status pill) + **Slot 15 (`COVERAGE BY BEAT (10)`)** programmatic summary card. |
| *Gap* | `626..630` | `4 px` | — | — |
| **Band 6** | `630..886` | `256 px` | Eyebrow `10 px` (`y=630..640`); **6 rows × 4 cols** (`y=642..885`), **`246 × 38 px`**, `gx=4`, `gy=3` | **23 Wide Wire Brief Cards** (compact beat glyph + region tag + right-aligned status pill + 1-line bold `10.4 px` headline across `234 px` + 1-line `8.8 px` fact across `234 px`) + **Slot 24 (`STATUS BADGE AUDIT`)** programmatic tally (`16 OFFICIAL • 11 CONFIRMED • 10 REPORTED • 3 CLAIM • 0 UNVERIFIED`). |
| *Gap* | `886..890` | `4 px` | — | — |
| **Band 7** | `890..936` | `46 px` | `996 × 46` (`axis x=90..934`, `76 px` L/R inset) | **UTC Timeline Strip (`FRIDAY 27 NOV 2026 — THE DAY IN UTC`):** 6 evenly spaced chronological nodes: `01:30*` NZ 65/130 tally • `04:00*` 45 drones St. Pete • `06:00` Nikkei +2.1% close • `09:30*` Amazon EU strikes • `12:30*` Eng tops Aus T20 • `18:00` NYSE 1pm ET close. |
| *Gap* | `936..940` | `4 px` | — | — |
| **Band 8** | `940..984` | `44 px` | 3 modules **`328 × 44 px`**, `gx=6` (`3×328 + 2×6 = 996`) | **MARKETS (FRI 27 NOV):** `Nikkei +2.1% (58,711) • Kospi +4.3% • Shanghai +3.7%` / `S&P fut +1.8% • Nasdaq +2% • Gold >$3,660 • Brent ~$97`. **WEATHER & ENERGY:** `W. Australia: BoM extreme heatwave alerts (El Nino)` / `US East: 660K Fri AM outages • Delhi smog clinics`. **GLOBAL SNAPSHOT:** `Black Fri: 126M shoppers (NRF) • $12.9B online (Adobe)` / `UN: 16 hunger zones • DRC Ebola 12,021 • Hormuz [CLAIM]`. |
| *Gap* | `984..988` | `4 px` | — | — |
| **Band 9** | `988..1018` | `30 px` | `996 × 30` (`x=14..1010`) | Top `1.5 px` ink rule + Line 1 verified Tier-1 sources + Line 2 programmatic totals (`FRIDAY, 27 NOVEMBER 2026 • 40 STORIES • 12 REGIONS • 17 SCENES (3 BIG + 14 SMALL) • 10 BEATS • 3 CLAIM / 0 UNVERIFIED`). |
| **Bottom Pad** | `1018..1024` | `6 px` | `1024 × 6` | Archival newsprint ground `#F6F3EC` |

---

### 8.5 Render-Number Audit Protocol (Mandatory Gate for Builder + Finisher)

Every build and revision pass MUST execute and log this 7-point audit BEFORE handoff to Muse:

1. **Zero Shell `$`-Expansion Rule (Authoring Time):** Never write `main.ts` through unquoted bash heredocs (`cat << EOF`) or double-quoted shell strings that can strip `$1` (`$12.9B` → `2.9B`, `$1.01T` → `.01T`). Author `main.ts` exclusively with file tools or single-quoted literals; grep `main.ts` for `$12.9B`, `$12B-$15B`, `$3,660`, `$97` to verify every currency string is intact.
2. **Hard Glyph Legibility Upgrade (`$` and `1`):** Increase `$` glyph advance from `0.62` to `0.66` with crisp top/bottom vertical bar extensions (`y = -0.04..1.04`) and slightly heavier stroke inside `18+ px` display numerals (`weight >= 1.9`). Never render currency strings smaller than `8.6 px` anywhere on the canvas.
3. **Programmatic Box-Fit Enforcement (`clipped=0`):** Ban unguarded `renderText` calls on variable-width copy or numeric callouts (including inside hero scenes and number tiles). Every text element MUST either use `fitBoxText` or run an explicit `assertTextFits(text, style, maxW)` check that increments `clippedBoxes` on violation. Build fails if `clippedBoxes > 0`.
4. **Edge-Margin & Padding Audit:** Verify minimum `14 px` canvas margin, `>= 12 px` inner L/R padding on all 6 Numbers Strip tiles (`>= 26 px` from outer canvas edge), `>= 8 px` inner padding on all 3 Big Hero cards, and `>= 6 px` inner padding on all grid cards. No digit or `$` symbol may come within `10 px` of a card border or `22 px` of a canvas edge.
5. **Character-by-Character PNG Readback (Mandatory Visual Inspection at `1024 px`):** Open the rendered `entry.png` at full `1024 × 1024` resolution and transcribe **every single number** visible in the pixels — character by character — across:
   - Band 1 Masthead & Strapline (`27`, `2026`, `40`, `12`, `17`, `10`, `126M`, `45`, `16`)
   - Band 2 Numbers Strip (`126M`, `$12.9B`, `+9.2%`, `45`, `+4.3%`, `+2.1%`, `58,711`, `65/130`, `16`)
   - Band 3 Hero Panels (all scene plaques + headlines + sublines: `126M`, `$12.9B`, `+9.2%`, `45`, `16` — confirm **zero** occurrences of `183M`, `$1T`, `$1.01T`, `2.9B`, `.01T`)
   - Band 4 Map Pins, Region Pills & Date Check (`6, 5, 3, 4, 3, 3, 3, 3, 2, 2, 3, 3` summing to `40`; excluded dates `25`, `26`, `10`)
   - Band 5 & Band 6 Story Cards & Beat/Badge Audit Cards (`+1.8%`, `+2%`, `660K`, `11`, `20+`, `-0.2%`, `-0.1%`, `26`, `6`, `11`, `+4.3%`, `+2.1%`, `58,711`, `+3.7%`, `48h`, `$12B-$15B`, `16`, `25`, `12,021`, `5,904`, `14`, `2.8M`, `65/130`, `5-12`, `108`, `2-1`, `$97`)
   - Band 7 UTC Timeline (`01:30*`, `04:00*`, `06:00`, `09:30*`, `12:30*`, `18:00`)
   - Band 8 Markets / Weather / Snapshot Strip (`+2.1%`, `58,711`, `+4.3%`, `+3.7%`, `+1.8%`, `+2%`, `>$3,660`, `~$97`, `660K`, `126M`, `$12.9B`, `16`, `12,021`)
   - Match EVERY transcribed number 1:1 against `STATE.md` §8 sources. Any missing leading `$`, clipped digit, or mismatch triggers an immediate fix + re-render.
6. **Zero Multi-Day / Projection Headline Check:** Confirm programmatically (and visually) that `183M`, `182.7M`, `$1T`, `$1.01T`, `47.5B`, `Q2 2027`, `Macy's` (outside `DATE CHECK` excluded list), `Kuwait` (outside `DATE CHECK` excluded list), `Savasleyka` (outside `DATE CHECK` excluded list), and `Bangchak` (outside `DATE CHECK` excluded list) do NOT appear in any story card, hero, or numbers tile.
7. **Thumbnail Legibility Check (`300 × 300 px`):** Downscale `entry.png` to `300 × 300` and verify immediate legibility of: `THE WORLD IN ONE DAY`, `FRIDAY, 27 NOVEMBER 2026`, all 6 big numerals in Band 2 (`126M`, `$12.9B`, `45`, `+4.3%`, `65/130`, `16`), all 3 Big Hero illustrations and titles in Band 3, and clean visual separation of Band 4 Map / Band 5 Featured Scenes / Band 6 Wire Briefs.

---

### 8.6 Complete 40-Story Dataset (12 Regions • 17 Scenes • 10 Beats • Strictly Fri 27 Nov 2026)

#### Dropped Pre-27 Nov Leaks Purged from Revisi-1 (Named in `DATE CHECK` / `STATE.md`)
- Revisi-1 `#2` Trump "fake GDP" post (**Thu 26 Nov** after Wed 25 Nov BEA revision) → **DROPPED**
- Revisi-1 `#4` Judge Cooper birthright ruling (**Wed 25 Nov**) → **DROPPED**
- Revisi-1 `#5` Iowa Army Ammunition Plant 5-ton lead blast (**Wed 25 Nov**) → **DROPPED**
- Revisi-1 `#10` Spain Canary Islands 120 UME troops mobilized (**Thu 26 Nov**) → **DROPPED**
- Revisi-1 `#14` Ukraine Savasleyka 5 warplanes strike (**24–25 Nov**, announced **25 Nov**) → **DROPPED**
- Revisi-1 `#15` Netanyahu Mossad Doha team (**unverified for Fri 27 Nov**) → **DROPPED**
- Revisi-1 `#16` Iraq closes al-Waleed & Pshta Kurdistan borders (**Thu 26 Nov**) → **DROPPED**
- Revisi-1 `#18` USTR Section 301 tariffs on 14 economies (**Wed 25 Nov**) → **DROPPED**
- Revisi-1 `#20` Hong Kong Tai Po 168 dead 1st anniversary (**Thu 26 Nov** anniversary of 26 Nov 2025 fire) → **DROPPED**
- Revisi-1 `#21` China Dacheng Bay 800m barge bridge drills (**1 Nov – mid-Nov** satellite window) → **DROPPED**
- Revisi-1 `#22` Indonesia Bogor mine flood (**Mon 23 Nov** flood onset) → **DROPPED**
- Revisi-1 `#23` Thailand Bangchak refinery fire & 4-unit shutdown (**Thu 26 Nov**) → **DROPPED**
- Revisi-1 `#30` South Africa pilot crash/capture in DRC (**Sun 22 Nov** crash) → **DROPPED**
- Revisi-1 `#34` Peru solar 1.24 GW (**Nov 19–27** multi-week window, replaced by stronger Fri 27 Nov LATAM Reuters Exclusive) → **DROPPED**

#### Master 40-Story Table (3 BIG Heroes + 14 Small-Scene Cards + 23 Wide Wire Briefs = 40)

| Slot | Placement | Action vs v2 | Region | Beat | Scene (`17` total) | Badge | Headline (Verbatim) | Verified Friday Detail (Verbatim) | Tier-1 Source (Fri 27 Nov 2026) |
|---|---|---|---|---|---|---|---|---|---|
| **H1** | Band 3 Hero 1 | **REPLACE** (v2 Hero) | `N. AMER` | Economy | **BIG #1** `hero_black_friday` | `REPORTED` | `BLACK FRIDAY: 126M SHOP TODAY` | `NRF est. 126M Fri shoppers; Adobe sees $12.9B online (+9.2%).` | NRF, Adobe Analytics (27 Nov) |
| **H2** | Band 3 Hero 2 | **NEW** (replaces #14) | `E. EUR` | Conflict | **BIG #2** `hero_st_petersburg` | `CONFIRMED` | `45 DRONES HIT ST. PETERSBURG` | `Fri AM swarm halts Pulkovo Airport, hits Tula rubber plant.` | Meduza, RBC-UA, Kyiv Post, AA (27 Nov) |
| **H3** | Band 3 Hero 3 | **PROMOTED** (v2 #32) | `GLOBAL` | Health | **BIG #3** `hero_un_hunger` | `OFFICIAL` | `UN: 16 HUNGER HOTSPOTS WORSEN` | `FAO/WFP Fri alert: Sudan, Yemen, Nigeria worst hit as aid drops.` | UN FAO/WFP, Reuters, WaPo (27 Nov) |
| **G1** | Band 5 Scene 1 | **KEEP** (v2 #3) | `N. AMER` | Tech | **SM #4** `cloud_breach` | `REPORTED` | `Hackers breach US Air Force 'Cloud One'` | `Reuters: control plane hit; migrations paused` | Reuters Exclusive (27 Nov) |
| **G2** | Band 5 Scene 2 | **KEEP** (v2 #7) | `W. EUR` | Trade | **SM #5** `amazon_strike` | `CONFIRMED` | `Amazon strikes hit 11 German sites, 20+ nations` | `ver.di Black Friday walkouts press pay pact` | UNI Global, ver.di, AA (27 Nov) |
| **G3** | Band 5 Scene 3 | **KEEP** (v2 #6) | `W. EUR` | Climate | **SM #6** `schiphol_turtles` | `OFFICIAL` | `Dutch seize 26 rare turtles at Schiphol` | `NVWA Fri: Vallarta mud turtles ex-Mexico` | Reuters, NVWA (27 Nov) |
| **G4** | Band 5 Scene 4 | **KEEP** (v2 #11) | `E. EUR` | Conflict | **SM #7** `baltic_drones` | `CONFIRMED` | `NATO scrambles jets; Latvia fires anti-drone` | `Estonia 6-county UAV alert; AWACS patrol` | AA, ERR (27 Nov) |
| **G5** | Band 5 Scene 5 | **KEEP** (v2 #13, upd.) | `M. EAST` | Conflict | **SM #8** `gulf_missiles` | `CLAIM` | `Coalition downs Houthi drone; Yemen strike claims 11` | `Houthis cite 11 dead in Al-Turba; Riyadh threat` | AP, Coalition, ToI (27 Nov) |
| **G6** | Band 5 Scene 6 | **KEEP** (v2 #17) | `M. EAST` | Culture | **SM #9** `f1_qatar` | `OFFICIAL` | `F1 Qatar GP opens; Antonelli tops FP1` | `Fri practice at Lusail; penultimate round` | Formula1.com, The Race (27 Nov) |
| **G7** | Band 5 Scene 7 | **KEEP** (v2 #19) | `E. ASIA` | Economy | **SM #10** `asia_rally` | `OFFICIAL` | `Kospi +4.3%, Nikkei +2.1% in 'Green Friday'` | `Nikkei 58,711; Shanghai +3.7% on Beijing aid` | AP, Bloomberg (27 Nov) |
| **G8** | Band 5 Scene 8 | **REPLACE** (v2 #21) | `E. ASIA` | Tech | **SM #11** `nvidia_chips` | `REPORTED` | `Restricted Nvidia Blackwell racks found in Shanghai` | `Bloomberg Fri: GB300 servers traced via loans` | Bloomberg (27 Nov) |
| **G9** | Band 5 Scene 9 | **REPLACE** (v2 #22) | `SE ASIA` | Trade | **SM #12** `hanoi_trade` | `CONFIRMED` | `ASEAN, CPTPP & EU wrap Hanoi tariff talks` | `Trade blocs close Fri talks after US tariff threat` | VietnamPlus, Reuters (27 Nov) |
| **G10** | Band 5 Scene 10 | **KEEP** (v2 #27) | `S. ASIA` | Politics | **SM #13** `bangladesh_hasina` | `CONFIRMED` | `Bangladesh warns Hasina faces arrest Dec 16` | `Dhaka rejects return bid; protests spark clashes` | Al Jazeera, Guardian (27 Nov) |
| **G11** | Band 5 Scene 11 | **KEEP** (v2 #29) | `S.S. AFR` | Health | **SM #14** `drc_ebola` | `OFFICIAL` | `DR Congo Ebola outbreak tops 12,021 cases` | `5,904 dead in Bundibugyo surge; conflict slows aid` | CBC, NPR, AA (27 Nov) |
| **G12** | Band 5 Scene 12 | **KEEP** (v2 #31) | `N. AFR` | Health | **SM #15** `sudan_famine` | `OFFICIAL` | `UN: Sudan famine rising; half shelters shut` | `Aid cuts hit 14 crisis states amid civil war` | UN, Al-Monitor (27 Nov) |
| **G13** | Band 5 Scene 13 | **NEW** (replaces #34) | `LATAM` | Diplomacy | **SM #16** `opec_pressure` | `REPORTED` | `Reuters: US pressed Venezuela, Iraq to quit OPEC` | `Blocked Caracas 2.8M-euro dues; Saudi stepped in` | Reuters Exclusive (27 Nov) |
| **G14** | Band 5 Scene 14 | **KEEP** (v2 #39) | `OCEANIA` | Disaster | **SM #17** `heatwave` | `OFFICIAL` | `BoM warns of extreme heatwave risk in W. Australia` | `Severe summer heat alerts for WA, Perth (El Nino)` | BoM Australia (27 Nov) |
| **G15** | Band 6 Brief 1 | **KEEP** (v2 #1, upd.) | `N. AMER` | Economy | Icon | `OFFICIAL` | `Wall St reopens: S&P fut +1.8%, Nasdaq +2%` | `Shortened Black Fri session closes 1pm ET` | AP, Bloomberg (27 Nov) |
| **G16** | Band 6 Brief 2 | **REPLACE** (v2 #2) | `N. AMER` | Politics | Icon | `REPORTED` | `US Republicans rethink broad global tariffs` | `AP Fri: living-cost backlash opens bipartisan challenge` | AP, BNN Bloomberg (27 Nov) |
| **G17** | Band 6 Brief 3 | **REPLACE** (v2 #4) | `N. AMER` | Disaster | Icon | `CONFIRMED` | `660K remain dark Fri AM in East Coast recovery` | `Utility crews restore lines Fri after Thu storm` | WaPo, PowerOutage.us (27 Nov) |
| **G18** | Band 6 Brief 4 | **REPLACE** (v2 #5) | `N. AMER` | Culture | Icon | `OFFICIAL` | `NFL Black Friday: Broncos visit Steelers` | `Week 12 marquee Fri kickoff on Prime; NBA slate` | Fox Sports, NFL (27 Nov) |
| **G19** | Band 6 Brief 5 | **REPLACE** (v2 #10) | `W. EUR` | Economy | Icon | `OFFICIAL` | `France Q3 GDP cut to -0.2%; recession confirmed` | `INSEE Fri revision downgrades flash -0.1%` | INSEE, Guardian (27 Nov) |
| **G20** | Band 6 Brief 6 | **KEEP** (v2 #9) | `W. EUR` | Politics | Icon | `CONFIRMED` | `Sanchez defies polls in final Spain rallies` | `Closing Fri rallies ahead of Sun 29 Nov vote` | Reuters (27 Nov) |
| **G21** | Band 6 Brief 7 | **KEEP** (v2 #8) | `W. EUR` | Tech | Icon | `REPORTED` | `Tesla moves to buy German robot-parts firm` | `EMAG antitrust filing; Optimus supply link` | Reuters (27 Nov) |
| **G22** | Band 6 Brief 8 | **KEEP** (v2 #12) | `E. EUR` | Diplomacy | Icon | `CONFIRMED` | `Zelenskyy slams Trump calling Putin 'friend'` | `BBC Kyiv interview warns of missile delays` | BBC, AP (27 Nov) |
| **G23** | Band 6 Brief 9 | **REPLACE** (v2 #15) | `M. EAST` | Diplomacy | Icon | `CONFIRMED` | `Saudi, Turkey, Pakistan hold defense pact talks` | `Islamabad Fri talks under Mecca Defense Pact` | WaPo, AA (27 Nov) |
| **G24** | Band 6 Brief 10 | **REPLACE** (v2 #16) | `M. EAST` | Conflict | Icon | `REPORTED` | `Israeli strike hits Gaza City Rimal building` | `Fri blast wounds civilians; Hamas disputes claim` | AA, MEE (27 Nov) |
| **G25** | Band 6 Brief 11 | **REPLACE** (v2 #18) | `E. ASIA` | Diplomacy | Icon | `CONFIRMED` | `North Korea shuts Swiss office, expels envoy` | `AP Fri: Pyongyang gives Astier 48h over sanctions` | AP, WaPo (27 Nov) |
| **G26** | Band 6 Brief 12 | **REPLACE** (v2 #23) | `SE ASIA` | Tech | Icon | `REPORTED` | `Nvidia freezes AI server shipments to SE Asia` | `Pauses Malaysia, SG, Thai, ID orders on US rules` | Malay Mail, TechNode (27 Nov) |
| **G27** | Band 6 Brief 13 | **KEEP** (v2 #24) | `SE ASIA` | Climate | Icon | `OFFICIAL` | `Thailand pins Myanmar mines for river poison` | `Arsenic over limits in Kok, Sai border rivers` | Reuters, The Hindu (27 Nov) |
| **G28** | Band 6 Brief 14 | **KEEP** (v2 #25) | `S. ASIA` | Economy | Icon | `REPORTED` | `Walmart-backed PhonePe restarts $12B-$15B IPO` | `Reuters: fintech eyes early-2027 India debut` | Reuters, Fin. Express (27 Nov) |
| **G29** | Band 6 Brief 15 | **KEEP** (v2 #26) | `S. ASIA` | Climate | Icon | `OFFICIAL` | `Delhi ramps up clinics as smog grips capital` | `Very poor air lingers Fri; chest clinics widened` | New Indian Express (27 Nov) |
| **G30** | Band 6 Brief 16 | **KEEP** (v2 #28) | `S.S. AFR` | Politics | Icon | `OFFICIAL` | `Kenya jails ex-governor Obado 25 years` | `High Court sentences Obado in 2018 murder case` | Nairobi Law Monthly (27 Nov) |
| **G31** | Band 6 Brief 17 | **REPLACE** (v2 #30) | `S.S. AFR` | Trade | Icon | `OFFICIAL` | `Coca-Cola HBC seals Africa bottler takeover` | `Closes controlling stake in Coca-Cola Bev. Africa` | BusinessWire, Reuters (27 Nov) |
| **G32** | Band 6 Brief 18 | **NEW** (N. AFR +1) | `N. AFR` | Diplomacy | Icon | `OFFICIAL` | `AU backs Ethiopia Sudan talks; Khartoum balks` | `AU chief welcomes bid; army rejects neutrality` | Sudan Tribune, AU (27 Nov) |
| **G33** | Band 6 Brief 19 | **KEEP** (v2 #33) | `LATAM` | Politics | Icon | `CLAIM` | `Costa Rica bars UN envoy Francesca Albanese` | `Cites security alert; court stays deportation Fri` | Al-Monitor, AA (27 Nov) |
| **G34** | Band 6 Brief 20 | **KEEP** (v2 #37) | `OCEANIA` | Politics | Icon | `OFFICIAL` | `New Zealand coalition falls 1 seat short` | `Final EC tally 65/130; TOP (7) holds balance` | Guardian, NZ EC (27 Nov) |
| **G35** | Band 6 Brief 21 | **KEEP** (v2 #35) | `OCEANIA` | Culture | Icon | `CONFIRMED` | `Overton 5-12 bowls Australia out for 108` | `England wins 3rd T20 at Gabba for 2-1 lead` | Sky Sports, Guardian (27 Nov) |
| **G36** | Band 6 Brief 22 | **KEEP** (v2 #36) | `GLOBAL` | Tech | Icon | `REPORTED` | `Microsoft: state hackers wield AI attack agents` | `Storm-0940 uses open-source ARTEX framework` | Microsoft Threat Intel (27 Nov) |
| **G37** | Band 6 Brief 23 | **KEEP** (v2 #38) | `GLOBAL` | Trade | Icon | `CLAIM` | `IRGC claims tanker hit mine in Strait of Hormuz` | `2nd tanker turns back; Brent ~$97 on supply fears` | IRGC, JPost, UKMTO (27 Nov) |

#### Programmatic Count Verification (Must Agree Across Bands 1, 4, 5, 6, 9)
- **Total Stories:** **`40`** (`3` BIG Heroes + `14` Small-Scene Cards + `23` Wire Briefs; `24 KEEP`, `1 PROMOTED`, `12 REPLACE`, `3 NEW` — 25 retained from revisi-1 + 15 freshly replaced/new).
- **Regions (`12`):** `N. AMER = 6` (15.0%), `W. EUR = 5` (12.5%), `M. EAST = 4` (10.0%), `E. EUR = 3`, `E. ASIA = 3`, `SE ASIA = 3`, `S. ASIA = 3`, `S.S. AFR = 3`, `OCEANIA = 3`, `GLOBAL = 3`, `N. AFR = 2`, `LATAM = 2` → **Sum = `40`**, zero 1-story regions, all 12 regions have at least one drawn scene.
- **Beats (`10`):** `Politics = 6` (15.0%), `Economy = 5`, `Tech = 5`, `Diplomacy = 5`, `Conflict = 4`, `Trade = 4`, `Climate = 3`, `Health = 3`, `Culture = 3`, `Disaster = 2` → **Sum = `40`**, every beat `>= 2`, max beat share **`15.0% < 20%` cap**, all 10 beats have at least one drawn scene.
- **Drawn Scenes (`17`):** **`3` BIG Hero Scenes (`316 × 92 px`)** + **`14` Small Scenes (`42 × 42 px`)** = **`17` scenes**.
- **Status Badges (`40`):** **`16 OFFICIAL`** (`#0F2942`), **`11 CONFIRMED`** (`#15803D`), **`10 REPORTED`** (`#1D4ED8`), **`3 CLAIM`** (`#B91C1C`), **`0 UNVERIFIED`**.

---

### 8.7 Step-by-Step Build Order & `main.ts` Modular Breakdown (Builder + Finisher Pipeline)

#### Single-Job `main.ts` File Architecture (Clean-Room Full Rewrite)

Organize `main.ts` into 9 cleanly named, single-responsibility sections (no cross-band spaghetti; every metric derived programmatically from the dataset):

1. **`PART 1 — PALETTE_AND_PNG_ENCODER`:** Exact `1024 × 1024` constants (`MARGIN_X = 14`, `CONTENT_W = 996`), editorial color tokens (including 4 status-badge colors), CRC-32 LUT, 5-mode deterministic scanline filter, and `encodePng24()`.
2. **`PART 2 — RASTER_SURFACE_2D`:** Anti-aliased `RasterSurface` (clip-stack, alpha blending, rects, vertical gradients, SDF rounded rects/frames, circles/rings, 4×4 supersampled polygons, distance-field polylines).
3. **`PART 3 — VECTOR_FONT_AND_BOX_FIT`:** Clean-room proportional stroke font with upgraded `$` (`adv: 0.66`, crisp vertical bar) and clean `'0'`/`'1'`, `measureString()`, `fitBoxText()`, and strict `assertFits()` guard (`clippedBoxes` counter).
4. **`PART 4 — VERIFIED_DATASET_20261127`:** Typed `const` arrays — `NUMBERS_STRIP[6]`, `HERO_TRIO[3]`, `FEATURED_SCENES[14]`, `WIRE_BRIEFS[23]`, `UTC_TIMELINE[6]`, `BOTTOM_STRIP`, `EXCLUDED_26NOV_EVENTS`, `REGION_META[12]`, `BEAT_META[10]`, `WORLD_LANDMASSES`, and `computeDatasetStats()`.
5. **`PART 5 — BEAT_ICONS_AND_STATUS_PILLS`:** `drawBeatIcon()` (10 crisp `10 × 10` glyphs) and `drawStatusBadge()` (`OFFICIAL`, `CONFIRMED`, `REPORTED`, `CLAIM` pills with exact width measurement).
6. **`PART 6 — THREE_BIG_HERO_SCENES`:** Dedicated panoramic `316 × 92 px` illustrators:
   - `drawHeroBlackFriday()` — crimson/emerald shopping bags + cart + crisp `$12.9B` price tag + bold `126M` Friday plaque (NO `183M`, NO `$1T`, NO tiny `9.4 px` telemetry bar!).
   - `drawHeroStPetersburg()` — midnight radar rings + St. Petersburg spire skyline + drone intercept burst + bold `45` counter + NATO jet silhouette.
   - `drawHeroUnHunger()` — deep-slate globe highlighting Africa/Middle East arc + crimson warning shield + bold `16` hotspots callout + empty grain stalk silhouette.
7. **`PART 7 — FOURTEEN_SMALL_SCENES`:** Dedicated `42 × 42 px` vignette renderer `drawSmallScene()` covering all 14 featured scenes (`cloud_breach`, `amazon_strike`, `schiphol_turtles`, `baltic_drones`, `gulf_missiles`, `f1_qatar`, `asia_rally`, `nvidia_chips`, `hanoi_trade`, `bangladesh_hasina`, `drc_ebola`, `sudan_famine`, `opec_pressure`, `heatwave`).
8. **`PART 8 — NINE_BAND_BROADSHEET_COMPOSITOR`:** Single-job band renderer helpers — `renderBand1MastheadAndStrap()`, `renderBand2NumbersStrip()`, `renderBand3HeroTrio()`, `renderBand4MapPillsAndDateCheck()`, `renderBand5FeaturedSceneGrid()`, `renderBand6WireBriefsMatrix()`, `renderBand7UtcTimeline()`, `renderBand8BottomModules()`, `renderBand9Footer()`.
9. **`PART 9 — ENTRYPOINT_AND_AUDIT_STDOUT`:** Renders PNG to `${MAKEFUN_OUTPUT_DIR || '/output'}/entry.png` and prints complete programmatic counts + `clippedBoxes` + every numeric string rendered in Bands 1–3 & 8 to stdout for automated audit comparison.

#### Step-by-Step Build Pipeline (DeepSeek Builder → Neon Finisher → Muse Coordinator)

1. **Step 1 — Blueprint & State Freeze (Antigravity Neon — THIS SESSION):** Write `BLUEPRINT.md` §8 and `STATE.md` §8. Zero edits to `main.ts`, zero node/git/kit runs.
2. **Step 2 — Dataset & Scene Draft (DeepSeek Builder, max 2 attempts per provider; fallback to Neon Solo immediately if providers time out / 502 / 503):**
   - Draft `PART 4` (`NUMBERS_STRIP[6]`, `HERO_TRIO[3]`, `FEATURED_SCENES[14]`, `WIRE_BRIEFS[23]`, `UTC_TIMELINE[6]`, `BOTTOM_STRIP`, `EXCLUDED_26NOV_EVENTS`) plus the 7 new vector illustrators (`hero_black_friday`, `hero_st_petersburg`, `hero_un_hunger`, `schiphol_turtles`, `nvidia_chips`, `hanoi_trade`, `opec_pressure`) verbatim from `BLUEPRINT.md` §8.6.
   - Use file tools only (no unquoted bash heredocs).
3. **Step 3 — Full Clean-Room Rewrite of `main.ts` (Neon Finisher — Pass 1 in single agy session):**
   - Author the complete 9-part `main.ts` implementing the exact `1024 × 1024` 9-band layout from §8.4 (full rewrite, NOT incremental patches on v2, so `thinking_reproduces` passes comfortably).
   - Render `entry.png` and inspect stdout metrics (`stories=40`, `regions=12`, `scenes=17`, `beats=10`, `clipped=0`, `size <= 1,048,576`).
4. **Step 4 — Mandatory Render-Number Audit & Dual-Scale Visual QA (Neon Finisher — Pass 2 Revision for `thinking_revised >= 2`):**
   - Execute all 7 steps of the **Render-Number Audit Protocol (§8.5)**: inspect `entry.png` at `1024 × 1024` AND `300 × 300`, read EVERY number character-by-character against `STATE.md` §8, confirm zero `$`-clipping, zero multi-day leaks, clean 3-hero readability at `300 px`, and crisp alignment of all 9 bands.
   - Apply a real visual/typographic refinement pass in `main.ts` (`thinking_revised >= 2`), re-render, and re-verify every number.
5. **Step 5 — Determinism Check & Documentation Sync (Neon Finisher):**
   - Run 2× byte-identical determinism check (`cmp /tmp/ni27-v3-a/entry.png /tmp/ni27-v3-b/entry.png`).
   - Update `README.md` (new 9-band description, 3-hero summary, 6-number strip, verified 40-story table with badges) and append `STATE.md` §9 (Build & Render-Number Audit Log).
6. **Step 6 — Coordinator Handoff (Muse ONLY):**
   - Muse runs kit `bundle` + `check` (`0 failed`), multimodal 2-way verbatim GLM mock-judge duel against both v4.1 and top-3 benchmarks on actual PNG pixels, clean commit (`AbralDevv`), push, and submission.

