# THE WORLD IN ONE DAY — Friday, 27 November 2026 (`news-image-20261127`)

> **Kit Anchor:** `makefun anchor faefe5f35d2f89f2a37dd6f43d7d359aad7c393f round 34327068`  
> **Competition:** `news-image-20261127` — *"Sum up 27 November's world news in one image"*  
> **Owner Wallet:** `3WXPLbR4WGs3SeVHDeiiZNQ3EvRtBhNfXXudhnMFawuB`

## What the Image Shows

`main.ts` deterministically renders a single `1024 × 1024` RGB8 PNG (`entry.png`) structured as a 7-band editorial broadsheet summarizing **Friday, 27 November 2026** world news in one glance, legible both at full resolution (`1024 px`) and thumbnail scale (`~300 px`):

1. **Band 1 — Masthead & Commanding Date Ribbon:** Editorial nameplate (`THE WORLD IN ONE DAY`) over a full-width deep-navy ribbon displaying **`FRIDAY, 27 NOVEMBER 2026`** in bold white alongside programmatically computed gold counters (`40 VERIFIED STORIES`, `12 REGIONS • 17 SCENES • 10 BEATS`).
2. **Band 2 — Lead-Story Hero Panel (`black_friday_hero`):** A bespoke `248 × 120 px` vector scene depicting **Black Friday 2026** — layered crimson, emerald, and amber shopping bags, hanging gold `SALE` and `DEAL` tags, a loaded shopping cart, and a high-contrast `183M SHOPPERS` plaque readable even at `300 px` — paired with the bold 2-line headline (`BLACK FRIDAY: 183M SHOPPERS` / `126M OUT TODAY; $1T SEASON`) and 2-line verified NRF/Adobe summary.
3. **Band 3 — World Map + 12-Region Legend & `DATE CHECK` Box:** An equirectangular vector world map with 12 color-coded, count-numbered pins synced to the `STORIES BY REGION` legend (`12 REGIONS • 40 TOTAL`), paired with an explicit `DATE CHECK • FRI 27 NOV 2026` verification panel attesting that every story occurred or was first reported on Friday, 27 November 2026 (zero cross-midnight items, zero pre-13 Nov events) and explaining the `[CLAIM]` / `[UNVERIF]` badges.
4. **Band 4 — Dense 5 × 8 Story Grid (39 Stories + Beat Index Card):** 39 self-contained story cells arranged in a staggered checkerboard of **16 bespoke `44 × 44 px` drawn scene vignettes** (2 per row, covering all 12 regions and all 10 beats) and **23 icon+text cells**, plus Slot #40 displaying the programmatically computed **`COVERAGE BY BEAT (10)`** summary card.
5. **Band 5 — UTC Chronological Timeline Strip (`FRIDAY 27 NOV 2026 — THE DAY IN UTC`):** 6 evenly spaced chronological milestones (`01:30*` NZ 65/130 tally → `05:30*` NATO Baltic alert → `06:00` Nikkei +2.1% close → `09:30*` Amazon EU strikes → `12:30*` England tops Australia T20 → `18:00` NYSE 1 p.m. ET close).
6. **Band 6 — Markets, Weather & Climate, and Global Snapshot Strip:** Three verified Friday, 27 November data modules covering global markets (`Nikkei +2.1% (58,711)`, `Kospi +4.3%`, `Shanghai +3.7%`, `EuroStoxx +1.2%`, `S&P fut +1.7%`, `Gold ~$3,650`, `Brent ~$97`), weather and climate (`Australia: extreme heat alerts in WA, NT`; `Delhi smog 'severe'; PM2.5 >200`), and global snapshot indicators (`Wall St reopens: Nasdaq fut +2% • S&P 7,304`; `Hormuz mine blast lifts Brent ~$97 • DRC Ebola 12,021`).
7. **Band 7 — Source & Programmatic Integrity Footer:** Lists the verified wire and primary outlets (`Reuters, AP, BBC, NPR, Bloomberg, Guardian, Al Jazeera, UN FAO/WFP, NRF, BoM, Microsoft`), explains `[CLAIM]` and `[UNVERIF]` badges, and prints programmatically computed totals matching every band above.

---

## Programmatic Coverage Counts

All displayed counts in the masthead, map legend, beat card, and footer are computed directly from the embedded `HERO_STORY` and `GRID_STORIES` arrays in `main.ts`:

- **Total Verified Stories:** **40** (1 Hero Lead + 39 Grid Stories)
- **Geographic Regions:** **12**
  - North America (`N. AMER`): **6**
  - Western Europe (`W. EUR`): **5**
  - Middle East / Gulf (`M. EAST`): **4**
  - East Asia (`E. ASIA`): **4**
  - Eastern Europe (`E. EUR`): **3**
  - Southeast Asia (`SE ASIA`): **3**
  - South Asia (`S. ASIA`): **3**
  - Sub-Saharan Africa (`S.S. AFR`): **3**
  - Oceania (`OCEANIA`): **3**
  - Global (`GLOBAL`): **3**
  - Latin America (`LATAM`): **2**
  - North Africa (`N. AFR`): **1**
- **Thematic Beats:** **10** (`Conflict` 5, `Politics` 7, `Economy` 5, `Disaster` 3, `Diplomacy` 4, `Trade` 3, `Climate` 4, `Tech` 3, `Culture` 3, `Health` 3 — max beat share **17.5%**, below 20% cap)
- **Drawn Scenes:** **17** (1 Hero `248 × 120 px` + 16 Grid vignettes `44 × 44 px`, covering all 12 regions and all 10 beats)
- **Attribution Labels:** **5** `[CLAIM]` (`#2`, `#13`, `#14`, `#33`, `#38`), **1** `[UNVERIF]` (`#30`)

---

## Full Verified Story Table (Friday, 27 November 2026)

Every story below occurred or was first reported on **Friday, 27 November 2026** (zero cross-midnight items):

| # | Headline | Region | Beat | Scene | Source | Date | Label |
|---:|---|---|---|---|---|---|---|
| **HERO** | **BLACK FRIDAY: 183M SHOPPERS / 126M OUT TODAY; $1T SEASON** (NRF: 183M shop Thanksgiving weekend, 126M on Fri; 59% use AI to hunt deals. Adobe sees $12.9B online Fri (+9.2%); $1.01T holiday season forecast.) | `N. AMER` | Economy | `black_friday_hero` (`248×120`) | NRF, Adobe | 27 Nov 2026 | Verified |
| 1 | Wall St reopens: Nasdaq fut +2% (S&P fut +1.7% to 7,304; half-day) | `N. AMER` | Economy | `wall_street` | AP, futures data | 27 Nov 2026 | Verified |
| 2 | Trump calls pre-vote GDP 'fake', wants probe (Disputes 4.3% vs 3.4% GDP without proof) | `N. AMER` | Politics | Icon | AP, Guardian | 27 Nov 2026 | `[CLAIM]` |
| 3 | Hackers breach US Air Force 'Cloud One' (Reuters: Cyber Command probes) | `N. AMER` | Tech | `cloud_breach` | Reuters Exclusive | 27 Nov 2026 | Verified |
| 4 | US judge blocks Trump birthright order (Judge Cooper halts revised DC rule) | `N. AMER` | Politics | Icon | Al Jazeera, AA | 27 Nov 2026 | Verified |
| 5 | EPA tests Iowa after 5-ton lead blast (Zero airborne lead found post-blast) | `N. AMER` | Climate | Icon | AP, CNN | 27 Nov 2026 | Verified |
| 6 | Dutch seize 26 rare turtles at Schiphol (NVWA: Vallarta mud turtles ex-Mexico) | `W. EUR` | Climate | Icon | Reuters | 27 Nov 2026 | Verified |
| 7 | Amazon strikes hit 11 German sites, 20+ nations (ver.di Black Friday walkouts) | `W. EUR` | Trade | `amazon_strike` | UNI Global | 27 Nov 2026 | Verified |
| 8 | Tesla moves to buy German robot-parts firm (EMAG filing; Optimus supply link) | `W. EUR` | Tech | Icon | Reuters | 27 Nov 2026 | Verified |
| 9 | Sanchez defies polls as Spain vote nears (Closing rallies Fri; vote Sun 29 Nov) | `W. EUR` | Politics | `spain_vote` | Reuters | 27 Nov 2026 | Verified |
| 10 | Spain sends military unit to Canary Islands (120 UME troops aid El Hierro surge) | `W. EUR` | Disaster | Icon | EuroWeekly, Corner | 27 Nov 2026 | Verified |
| 11 | NATO scrambles jets; Latvia fires anti-drone (Estonia 6-county UAV alert) | `E. EUR` | Conflict | `baltic_drones` | AA, Odessa | 27 Nov 2026 | Verified |
| 12 | Zelenskyy slams Trump calling Putin 'friend' (Warns BBC of grid strikes & delays) | `E. EUR` | Diplomacy | Icon | BBC, WaPo | 27 Nov 2026 | Verified |
| 13 | Coalition downs Houthi drone for Riyadh (Coalition: drone downed en route to Riyadh) | `M. EAST` | Conflict | `gulf_missiles` | Coalition | 27 Nov 2026 | `[CLAIM]` |
| 14 | Ukraine says it hit 5 Russian warplanes (3 MiG-31s, 2 Su-34s hit at Savasleyka) | `E. EUR` | Conflict | Icon | Ukr General Staff | 27 Nov 2026 | `[CLAIM]` |
| 15 | Netanyahu sends Gaza talks team to Qatar (Mossad-led team leaves Fri for Doha) | `M. EAST` | Diplomacy | Icon | AP | 27 Nov 2026 | Verified |
| 16 | Iraq shuts 2 Kurdistan borders to Syria, Iran (Baghdad closes al-Waleed & Pshta) | `M. EAST` | Politics | Icon | Rudaw, Saudi Gazette | 27 Nov 2026 | Verified |
| 17 | F1 Qatar Grand Prix opens at Lusail (Fri practice; penultimate round) | `M. EAST` | Culture | `f1_qatar` | F1, Gulf News | 27 Nov 2026 | Verified |
| 18 | Asia & EU slam US Section 301 tariff plan (14 economies hit; up to 20% on China) | `E. ASIA` | Trade | Icon | SCMP, USTR | 27 Nov 2026 | Verified |
| 19 | Nikkei +2.1%, Kospi +4.3% in 'Green Friday' (Shanghai +3.7%, Hang Seng +2.1%) | `E. ASIA` | Economy | `asia_rally` | Bloomberg | 27 Nov 2026 | Verified |
| 20 | Hong Kong mourns 168 Tai Po fire dead (Anger as staff clear 1st-year flowers) | `E. ASIA` | Culture | Icon | AP, SCMP | 27 Nov 2026 | Verified |
| 21 | China drills 800m barge bridge off Fujian (PLA causeway; Taiwan vote eve) | `E. ASIA` | Conflict | `taiwan_bridge` | Reuters, TWNews | 27 Nov 2026 | Verified |
| 22 | Indonesia Bogor mine flood tops 12 dead (Rescuers pump 100m West Java shaft) | `SE ASIA` | Disaster | Icon | WaPo, Al Jazeera | 27 Nov 2026 | Verified |
| 23 | Thailand halts all 4 Bangchak refinery units (Fri safety probe; 7+ injured) | `SE ASIA` | Disaster | `bangkok_refinery` | Nation, ThaiPBS | 27 Nov 2026 | Verified |
| 24 | Thailand pins Myanmar mines for river poison (Arsenic over limits in Kok, Sai, Ruak) | `SE ASIA` | Diplomacy | Icon | Reuters | 27 Nov 2026 | Verified |
| 25 | Walmart-backed PhonePe restarts $12B-$15B IPO (Reuters: eyes early-2027 India debut) | `S. ASIA` | Economy | Icon | Reuters, EPI | 27 Nov 2026 | Verified |
| 26 | Delhi curbs traffic as smog hits 'severe' (PM2.5 >200; court weighs BS-VI ban) | `S. ASIA` | Climate | Icon | Livemint, WION | 27 Nov 2026 | Verified |
| 27 | Bangladesh warns Hasina faces arrest Dec 16 (Aides held; Gopalganj curbed) | `S. ASIA` | Politics | `bangladesh_hasina` | Al Jazeera, HT | 27 Nov 2026 | Verified |
| 28 | Kenya jails ex-governor Obado 25 years (High Court rules in 2018 murder case) | `S.S. AFR` | Politics | Icon | The Star Kenya | 27 Nov 2026 | Verified |
| 29 | DR Congo Ebola outbreak tops 12,021 cases (~5,904 dead; Ituri clashes) | `S.S. AFR` | Health | `drc_ebola` | AA, NPR | 27 Nov 2026 | Verified |
| 30 | S. Africa probes pilot capture by DRC rebels (M23-linked group cites South Kivu) | `S.S. AFR` | Conflict | Icon | SABC, The Citizen | 27 Nov 2026 | `[UNVERIF]` |
| 31 | UN: Sudan famine rising; half shelters shut (Aid cuts hit 14 crisis states) | `N. AFR` | Health | `sudan_famine` | UN, Al-Monitor | 27 Nov 2026 | Verified |
| 32 | UN: hunger to worsen in 16 hotspots (FAO/WFP: Sudan, Yemen top list; aid -2/3) | `GLOBAL` | Health | Icon | Reuters | 27 Nov 2026 | Verified |
| 33 | Costa Rica bars UN envoy Francesca Albanese (Security alert; UN protests) | `LATAM` | Diplomacy | `costa_rica_un` | Al-Monitor | 27 Nov 2026 | `[CLAIM]` |
| 34 | Peru solar hits 1.2 GW, 4.3% of power (Ministry: 22 plants, 1,241 MW) | `LATAM` | Economy | Icon | Renewables Now | 27 Nov 2026 | Verified |
| 35 | Overton 5-12 bowls Australia out for 108 (England wins 3rd T20 (DLS) for 2-1) | `OCEANIA` | Culture | Icon | Guardian, Al Jazeera | 27 Nov 2026 | Verified |
| 36 | Microsoft: hackers wield AI attack agents (State crews use ARTEX framework) | `GLOBAL` | Tech | Icon | Microsoft | 27 Nov 2026 | Verified |
| 37 | New Zealand coalition falls 1 seat short (65/130 seats; TOP kingmaker) | `OCEANIA` | Politics | `nz_parliament` | Guardian, NZ EC | 27 Nov 2026 | Verified |
| 38 | Tanker hits mine in Hormuz; 2nd turns back (IRGC: supertanker ablaze; unverified) | `GLOBAL` | Trade | Icon | DPA, IRIB | 27 Nov 2026 | `[CLAIM]` |
| 39 | Extreme heatwave warnings grip W. Australia (BoM: extreme alerts WA; severe NT) | `OCEANIA` | Climate | `heatwave` | BoM | 27 Nov 2026 | Verified |

---

## Architecture & How to Run

- **Runtime:** Native Node 22+ TypeScript (`node main.ts`), **standard library only** (`node:fs`, `node:path`, `node:zlib`). Zero third-party packages, zero install step, zero network access at runtime.
- **Deterministic Hand-Written PNG Encoder:** Encodes `1024 × 1024` 8-bit RGB (`color type 2`, non-interlaced) using per-row 5-mode adaptive PNG filtering, CRC-32 checksums, and `zlib.deflateSync(..., { level: 9 })` with no timestamps or random ancillary chunks.
- **Clean-Room Renderer:** All rasterization primitives, proportional vector glyph definitions, world landmass outlines, hero/grid vector illustrations, and dataset structures are written from scratch.

### Render & Determinism Verification

```bash
mkdir -p /tmp/ni27-a /tmp/ni27-b
MAKEFUN_OUTPUT_DIR=/tmp/ni27-a node main.ts
MAKEFUN_OUTPUT_DIR=/tmp/ni27-b node main.ts
cmp /tmp/ni27-a/entry.png /tmp/ni27-b/entry.png && echo "Byte-identical!"
```
