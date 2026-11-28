# THE WORLD IN ONE DAY — Friday, 27 November 2026 (`news-image-20261127`)

[![make.fun bounty](https://make.fun/badge/news-image-20261127.svg)](https://make.fun/bounty/news-image-20261127)
[![make.fun rank](https://make.fun/badge/news-image-20261127/AbralDevv/news-image-20261127/rank.svg)](https://make.fun/bounty/news-image-20261127)
[![make.fun reward](https://make.fun/badge/news-image-20261127/AbralDevv/news-image-20261127/reward.svg)](https://make.fun/bounty/news-image-20261127)

> **Entry for:** [news-image-20261127 on make.fun](https://make.fun/bounty/news-image-20261127) — *"Sum up 27 November's world news in one image"*  
> **Kit Anchor:** `makefun anchor faefe5f35d2f89f2a37dd6f43d7d359aad7c393f round 34327068`  
> **Owner Wallet:** `3WXPLbR4WGs3SeVHDeiiZNQ3EvRtBhNfXXudhnMFawuB`

---

## Revision 4.1 Redesign (Current Entry — Single-Source Catalog + 6-Section Front Page, 33 Stories)

> **Rev-4.1 Update:** Refactored `PART 4` into a single canonical `STORIES` source table with pure derived builders (`deriveHeroTriptych`, `deriveSceneReports`, `deriveAlsoOnStories`, `deriveHeadlineMetrics`, `deriveUtcChronology`, `derivePreFridayExclusions`, `deriveAuditedEstimateTokens`, `assembleEdition`) eliminating parallel duplicated constants, plus deepened vector shading/detail across all 3 hero illustrations and strengthened `300 px` small-scene location badges. **All 33 facts, headlines, numbers, dates, regions, tiers, and `[EST]`/`[CLAIM]` labels are 100% unchanged from Revision 4.**

`main.ts` deterministically renders a single `1024 x 1024` RGB8 PNG (`entry.png`, **`459,486` bytes / `448.7 KiB`**) redesigned from the ground up around a high-contrast, 300px-legible **6-section editorial broadsheet** summing up **Friday, 27 November 2026** across **33 stories, 7 bold regions (12 internal sub-zones), 10 thematic beats, and 13 bespoke vector scenes**.

### What Changed vs. Revision 3
- **Giant Dominant Masthead:** Replaced Rev-3's thin nameplate/ribbon with a full-bleed dark navy top bar (`THE WORLD IN ONE DAY` | `33 STORIES • 7 REGIONS • ALL FROM THIS ONE DAY`), giant `59 px` bold navy serif **`Friday 27 November 2026`** spanning ~85% canvas width, crimson bold 3-story strapline, 7 saturated region pills (`EUROPE 7`..`WORLD 2`), and a sleek navy `UTC` chronology strip.
- **Hard-News Vivid Heroes (`250 x 144 px` each):** Replaced Rev-3's forecast/text-box heroes (Black Friday, St. Petersburg radar, UN shield) with 3 fully illustrated hard-news scenes: (1) Wellington Beehive Parliament + 130-seat Hemicycle (`65/130`, `66 NEEDED`), (2) US East Thanksgiving Storm lightning + snapped power pylon + blacked-out skyline (`800,000` without power), and (3) NYSE neoclassical facade + draped US flag + emerald rally chart (`S&P 500 +1.60%`). Black Friday `126M [EST]` is demoted to Scene `#13` (`FORECAST` + `[EST]`).
- **Full-Height Dark Navy Numbers Column:** Replaced Rev-3's cramped horizontal 6-tile strip with a bold `204 x 264 px` navy sidebar showcasing 6 hard-news figures (`800,000`, `65/130`, `+1.60%`, `+4.2%`, `12,021`, `16`) with zero forecasts and self-contained captions.
- **5.6x Larger Panoramic Small Scenes (`188 x 52 px`):** Cut cluttered Rev-3 lower boxes (Markets, Weather & Energy, Global Snapshot, Wire Briefs, Stories by Region, Coverage by Beat, Epistemic Audit) to give 10 illustrated scenes (`#4–#13`) wide panoramic vector artwork in a clean `2 x 5` grid, paired below with a framed 2-column `ALSO ON` digest (`#14–#33`), a `292 x 152 px` equirectangular world map with **13 zero-overlap numbered pins**, a crimson-framed `DATE CHECK` box with **5 named pre-Friday exclusions**, and a 3-line editorial footer.
- **Zero Contradictions:** Unified **`33 STORIES • 7 REGIONS`** programmatically across top bar, 7 region pills, and footer (`7+4+4+7+6+3+2 = 33`), and purged Rev-3's morning `~660K` storm estimate so only end-of-day `800,000 [REPORTED]` appears.

### Coordinator-Approved Deviations & Pipeline Note
- **Typography & API Deviations:** `FitBoxOptions` intentionally has no `italic` field (PART 1–3 kept untouched); the strapline renders in **crimson bold**. The masthead date uses `c.checked` (`size: 59`, `scaleX: 1.05`, `serif: true`) so curved ascenders/descenders are never clipped by `fitBoxText`'s tight box clip while keeping PART 1–3 verbatim. `drawSmallScene` takes `(surf, kind, x, y, w, h, accent, onCheck?)` for `188 x 52 px` panels. All copy uses strictly ASCII-safe `FONT_GLYPHS` characters.
- **Pipeline Note (DeepSeek Fallback):** DeepSeek completed the Rev-4 palette and 33-story catalog (`DS1–DS3`, with `HEADLINE_METRICS` captions synced to `BLUEPRINT-REV4.md` §3 during assembly), then failed 6 consecutive attempts on art + compositor chunks (MillionSeek HTTP 503/502 and 120s timeouts across parallel, sequential, and slim prompts; Sandbase returned empty content after exhausting reasoning budget). Per coordinator instruction, Antigravity Neon authored `PART 5` (3 heroes + 10 panoramic scenes) and `PART 8/9` (6-section compositor + deterministic audit) and completed visual/mechanical finishing.

---

## Programmatic Counts & Verification (Revision 4.1)

- **Dimensions & Format:** `1024 x 1024` RGB8 PNG (`bit_depth=8`, `color_type=2`)
- **Size:** **`459,486` bytes** (`448.7 KiB`, strictly `<= 1,048,576` bytes)
- **SHA-256 (2x byte-identical, `cmp` exit `0`):** `eafea6e9234e150f730093de4335156c98cca91031936acc83350e19e54b95e2`
- **Stdout Audit Line:**
  ```text
  sections=6, stories=33, regions=7, subzones=12, scenes=13, beats=10, also_on=20, official=14, confirmed=8, reported=7, forecast=1, claim=3, estimates_labelled=4, clipped=0
  ```
- **Region Pills (7, sum = 33):** `EUROPE=7`, `MIDDLE EAST=4`, `AFRICA=4`, `ASIA=7`, `AMERICAS=6`, `OCEANIA=3`, `WORLD=2`
- **Beats (10, sum = 33):** `Politics=5`, `Economy=5`, `Conflict=4`, `Diplomacy=4`, `Health=3`, `Tech=3`, `Trade=3`, `Climate=2`, `Culture=2`, `Disaster=2`
- **Audited `[EST]` Tokens (4/4 labelled):** `126M`, `$12.9B`, `+9.2%` (`#13`), `$12B-$15B` (`#27`)
- **Visual QA (`1024 px` + `300 px`):** Verified across Revision 4 + Revision 4.1 render passes — deepened Beehive facade ribs & hemicycle sector shading, storm anvil/rain/pylon cross-arms, NYSE pediment relief/flag folds/chart grid, stronger `14.8 px` small-scene location capsules, and clean badge-to-art separation (`#8`, `#12`, `#13`). Zero text overlaps, zero missing glyphs, zero pin collisions on map (`1–13`), and clean `300 x 300 px` legibility.

---

## Summary Table — All 33 Stories (Friday, 27 November 2026)

### Section 2 — 3 Hero Leads (`#1–#3`, `250 x 144 px` Art)

| # | Location | Region (`Sub-Zone`) | Beat | Tier | Headline | Source |
|---:|---|---|---|---|---|---|
| **1** | WELLINGTON | `OCEANIA` (`OCEANIA`) | Politics | `OFFICIAL` | NZ coalition falls one seat short in final count | Electoral Commission • ABC • Reuters |
| **2** | US EAST | `AMERICAS` (`N. AMER`) | Disaster | `REPORTED` | Thanksgiving storm cuts power to 800,000 | PowerOutage.us • Reuters • WaPo |
| **3** | NEW YORK | `AMERICAS` (`N. AMER`) | Economy | `OFFICIAL` | Wall St rally caps best week in 19 months | NYSE close • CNBC • Quartz |

### Section 3 — 10 Illustrated Panoramic Scenes (`#4–#13`, `188 x 52 px` Art)

| # | Location | Region (`Sub-Zone`) | Beat | Tier | Headline | Source |
|---:|---|---|---|---|---|---|
| **4** | HORMUZ | `MIDDLE EAST` (`M. EAST`) | Conflict | `CLAIM` | Iran claims tanker hit mine in Hormuz | IRGC • AP • The Hill |
| **5** | GAZA CITY | `MIDDLE EAST` (`M. EAST`) | Conflict | `REPORTED` | Israeli strike hits Gaza Rimal building | AA • MEE (27 Nov) |
| **6** | TOKYO/SHANGHAI | `ASIA` (`E. ASIA`) | Economy | `OFFICIAL` | Asia surges: Kospi +4.3%, CSI 300 +4.2% | AP • Reuters • Bloomberg |
| **7** | BRUSSELS | `EUROPE` (`W. EUR`) | Politics | `OFFICIAL` | EU summit ends with no budget deal | EU Council • AP • Reuters |
| **8** | GERMANY/EU | `EUROPE` (`W. EUR`) | Trade | `CONFIRMED` | Amazon strikes hit 20+ nations, 11 German sites | UNI Global • ver.di • AA |
| **9** | DR CONGO | `AFRICA` (`S.S. AFR`) | Health | `OFFICIAL` | DR Congo Ebola hits 12,021 cases (cumul.) | DRC Health Min. • NPR • CBC |
| **10** | GENEVA/UN | `WORLD` (`GLOBAL`) | Health | `OFFICIAL` | UN warns 16 acute hunger zones worsen | UN FAO/WFP • Reuters |
| **11** | LUSAIL, QATAR | `MIDDLE EAST` (`M. EAST`) | Culture | `OFFICIAL` | F1 Qatar GP: Antonelli fastest in FP1 | Formula 1 • Sky Sports |
| **12** | KYIV | `EUROPE` (`E. EUR`) | Diplomacy | `CONFIRMED` | Zelenskyy slams Trump Putin 'friend' jibe | BBC • AP (27 Nov) |
| **13** | UNITED STATES | `AMERICAS` (`N. AMER`) | Economy | `FORECAST` | Black Friday: 126M shoppers expected [EST] | NRF • Adobe [EST] |

### Section 4 — 20 `ALSO ON FRIDAY 27 NOVEMBER` Stories (`#14–#33`)

| # | Region (`Sub-Zone`) | Beat | Tier | One-Line Report | Source |
|---:|---|---|---|---|---|
| **14** | `EUROPE` (`W. EUR`) | Economy | `OFFICIAL` | France Q3 GDP cut to -0.2%; recession confirmed | INSEE, Guardian |
| **15** | `EUROPE` (`W. EUR`) | Politics | `CONFIRMED` | Sanchez defies polls in final Spain rallies | Reuters |
| **16** | `EUROPE` (`W. EUR`) | Climate | `OFFICIAL` | Dutch seize 26 rare turtles at Schiphol airport | Reuters, NVWA |
| **17** | `EUROPE` (`E. EUR`) | Conflict | `CONFIRMED` | NATO scrambles jets; Latvia fires anti-drone | AA, ERR |
| **18** | `MIDDLE EAST` (`M. EAST`) | Conflict | `CLAIM` | Coalition downs Houthi drone; 11 dead [CLAIM] | AP, Coalition |
| **19** | `AFRICA` (`N. AFR`) | Health | `OFFICIAL` | UN: Sudan famine rising; half of shelters shut | UN, Al-Monitor |
| **20** | `AFRICA` (`N. AFR`) | Diplomacy | `OFFICIAL` | AU backs Ethiopia Sudan talks; Khartoum balks | Sudan Tribune, AU |
| **21** | `AFRICA` (`S.S. AFR`) | Trade | `OFFICIAL` | Coca-Cola HBC seals Africa bottler takeover | BusinessWire, Reuters |
| **22** | `ASIA` (`E. ASIA`) | Diplomacy | `CONFIRMED` | North Korea shuts Swiss office, expels envoy | AP, WaPo |
| **23** | `ASIA` (`E. ASIA`) | Tech | `REPORTED` | Restricted Nvidia Blackwell racks in Shanghai | Bloomberg |
| **24** | `ASIA` (`SE ASIA`) | Trade | `CONFIRMED` | ASEAN, CPTPP & EU wrap Hanoi tariff talks | VietnamPlus, Reuters |
| **25** | `ASIA` (`SE ASIA`) | Climate | `OFFICIAL` | Thailand pins Myanmar mines for river arsenic | Reuters, The Hindu |
| **26** | `ASIA` (`S. ASIA`) | Politics | `CONFIRMED` | Bangladesh warns Hasina faces arrest Dec 16 | Al Jazeera, Guardian |
| **27** | `ASIA` (`S. ASIA`) | Economy | `REPORTED` | PhonePe restarts $12B-$15B [EST] IPO bid | Reuters, Fin. Express |
| **28** | `AMERICAS` (`N. AMER`) | Tech | `REPORTED` | Hackers breach US Air Force 'Cloud One' | Reuters Exclusive |
| **29** | `AMERICAS` (`LATAM`) | Diplomacy | `REPORTED` | Reuters: US pressed Venezuela, Iraq to quit OPEC | Reuters Exclusive |
| **30** | `AMERICAS` (`LATAM`) | Politics | `CLAIM` | Costa Rica bars UN envoy Albanese [CLAIM] | Al-Monitor, AA |
| **31** | `OCEANIA` (`OCEANIA`) | Culture | `CONFIRMED` | Overton 5-12 bowls Australia out for 108 | Sky Sports, Guardian |
| **32** | `OCEANIA` (`OCEANIA`) | Disaster | `OFFICIAL` | BoM warns extreme heatwave risk in W. Australia | BoM Australia |
| **33** | `WORLD` (`GLOBAL`) | Tech | `REPORTED` | Microsoft: Storm-0940 uses ARTEX AI attack agents | Microsoft Threat Intel |

### Section 5 — `DATE CHECK` Named Pre-Friday Exclusions (Zero Shown as 27 Nov News)
- `Kuwait strike, 2 killed (Thu 26 Nov)`
- `Gaza strikes, 10 killed (Thu 26 Nov)`
- `Macy's parade postponed (Thu 26 Nov)`
- `Bangchak refinery blast (Thu 26 Nov)`
- `Savasleyka airbase strike (Tue 25 Nov)`

---

## Deterministic Render Command

- **Runtime:** Native Node 22+ TypeScript (`node main.ts`), **stdlib only** (`node:fs`, `node:path`, `node:zlib`). Zero external packages, zero network access, zero runtime randomness/clock dependence.

```bash
mkdir -p out1 out2
MAKEFUN_OUTPUT_DIR=out1 node main.ts
MAKEFUN_OUTPUT_DIR=out2 node main.ts
cmp -s out1/entry.png out2/entry.png && sha256sum out1/entry.png
```
