# THE WORLD IN ONE DAY — Friday, 27 November 2026 (`news-image-20261127`)

> **Kit Anchor:** `makefun anchor faefe5f35d2f89f2a37dd6f43d7d359aad7c393f round 34327068`  
> **Competition:** `news-image-20261127` — *"Sum up 27 November's world news in one image"*  
> **Owner Wallet:** `3WXPLbR4WGs3SeVHDeiiZNQ3EvRtBhNfXXudhnMFawuB`

## What the Image Shows

`main.ts` deterministically renders a single `1024 × 1024` RGB8 PNG (`entry.png`) structured as a 7-band editorial broadsheet summarizing **Friday, 27 November 2026** world news in one glance, legible both at full resolution (`1024 px`) and thumbnail scale (`~300 px`):

1. **Band 1 — Masthead & Commanding Date Ribbon:** Editorial nameplate (`THE WORLD IN ONE DAY`) over a full-width deep-navy ribbon displaying **`FRIDAY, 27 NOVEMBER 2026`** in bold white alongside programmatically computed gold counters (`40 VERIFIED STORIES`, `12 REGIONS • 17 SCENES • 10 BEATS`).
2. **Band 2 — Lead-Story Hero Panel:** A bespoke `248 × 120 px` vector scene depicting the US East Coast Thanksgiving storm aftermath (storm cloud, lightning, wind-driven rain, coastal flood wave) alongside Manhattan's skyline and the tethered giant crimson-and-gold **Macy's 100th Thanksgiving Day Parade** balloon staged for its historic Saturday, 28 November reschedule, paired with a bold 2-line headline and 2-line verified factual summary.
3. **Band 3 — World Map + 12-Region Legend & `DATE CHECK` Box:** An equirectangular vector world map with 12 color-coded, count-numbered pins synced to the `STORIES BY REGION` legend (`12 REGIONS • 40 TOTAL`), paired with an explicit `DATE CHECK • FRI 27 NOV 2026` verification panel documenting single-day scope, zero pre-13 Nov events, and the `[CLAIM]` / `[UNVERIF]` badge key.
4. **Band 4 — Dense 5 × 8 Story Grid (39 Stories + Beat Index Card):** 39 self-contained story cells arranged in a staggered checkerboard of **16 bespoke `44 × 44 px` drawn scene vignettes** (2 per row, covering all 12 regions and all 10 beats) and **23 icon+text cells**, plus Slot #40 displaying the programmatically computed **`COVERAGE BY BEAT (10)`** summary card.
5. **Band 5 — UTC Chronological Timeline Strip (`FRIDAY 27 NOV 2026 — THE DAY IN UTC`):** 6 evenly spaced chronological milestones (`01:30*` NZ 65/130 tally → `05:30*` NATO Baltic alert → `06:00` Nikkei +2.1% close → `09:30*` Amazon EU strikes → `12:30*` England beats Australia T20 → `18:00` NYSE 1 p.m. ET close).
6. **Band 6 — Markets, Weather & Climate, and Global Snapshot Strip:** Three verified 27 November data modules covering "Green Friday" equities/commodities (`Nikkei +2.1%`, `Kospi +4.3%`, `Shanghai +3.7%`, `EuroStoxx +1.2%`, `S&P fut +1.8%`, `Gold ~$3,670`, `Brent ~$93`), extreme weather/climate (`~1M` peak outages, `70 mph` gusts, `1.82 in` NYC rain, `Earth >+2°C` for 7 days, `Delhi PM2.5 >200`), and global headline indicators (`183M` Black Friday shoppers / `$1T+` / `59% AI`, `UNCTAD 0%` sea trade growth, `DRC Ebola 12,021` cases).
7. **Band 7 — Source & Programmatic Integrity Footer:** Lists the verified wire outlets, explains `[CLAIM]` and `[UNVERIF]` badges, and prints programmatically computed totals matching every band above.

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
  - Global (`GLOBAL`): **3**
  - North Africa (`N. AFR`): **2**
  - Latin America (`LATAM`): **2**
  - Oceania (`OCEANIA`): **2**
- **Thematic Beats:** **10** (`Conflict` 6, `Politics` 6, `Economy` 5, `Disaster` 5, `Diplomacy` 4, `Trade` 3, `Climate` 3, `Tech` 3, `Culture` 3, `Health` 2)
- **Drawn Scenes:** **17** (1 Hero `248 × 120 px` + 16 Grid vignettes `44 × 44 px`, covering all 12 regions and all 10 beats)
- **Attribution Labels:** **4** `[CLAIM]`, **1** `[UNVERIF]` (unverified single-source/rebel report under investigation)

---

## Full Verified Story Table (Friday, 27 November 2026)

| # | Headline | Region | Beat | Scene | Source | Date | Label |
|---:|---|---|---|---|---|---|---|
| **HERO** | **Storm aftermath: NYC stages postponed 100th Macy's Parade** (~1M peak outages, 70 mph gusts, 1.82 in Central Park rain, 400+ flights cut, 2,000+ delayed, DC flood alerts; Sat 28 Nov reschedule) | `N. AMER` | Disaster | Hero (`248×120`) | Reuters, NPR, USA Today, CBS | 27 Nov 2026 (Fri aftermath & Sat prep; delay announced 25 Nov) | Verified |
| 1 | Black Friday eyes 183M shoppers, $1T+ sales (59% plan AI tools; US futures rebound) | `N. AMER` | Economy | `black_friday` | NPR, Bloomberg, Business Insider | 27 Nov 2026 | Verified |
| 2 | Trump calls pre-vote GDP 'fake', wants probe (Q3 revision 3.4% to 4.3%) | `N. AMER` | Politics | Icon | AP, The Guardian, Time | 27 Nov 2026 | `[CLAIM]` |
| 3 | Hackers breach US Air Force 'Cloud One' (Cyber Command probes upgrade hack) | `N. AMER` | Tech | `cloud_breach` | Reuters Exclusive | 27 Nov 2026 | Verified |
| 4 | US judge blocks Trump birthright order (Judge Christopher Cooper halts DC rule) | `N. AMER` | Politics | Icon | Al Jazeera, AA | 27 Nov 2026 coverage | Verified |
| 5 | EPA tests Iowa after 5-ton lead blast (zero airborne lead detected post-disposal) | `N. AMER` | Climate | Icon | AP, CNN, CBS | 27 Nov 2026 test results | Verified |
| 6 | EU backs Spain's de Cos for ECB chief (tapped to succeed Christine Lagarde) | `W. EUR` | Economy | Icon | CNN, European Council | 26–27 Nov 2026 | Verified |
| 7 | Amazon strikes hit 11 German sites, 20+ nations (ver.di Black Friday walkouts) | `W. EUR` | Trade | `amazon_strike` | UNI Global, Retail Gazette, outlets | 27 Nov 2026 | Verified |
| 8 | AFP offline as France warns of cyber surge (ANSSI cites 'unprecedented' threat) | `W. EUR` | Tech | Icon | AA, MLQ | 26–27 Nov 2026 | Verified |
| 9 | EU budget summit collapses; talks Dec 17 (frugal states boycott 2028–34 talks) | `W. EUR` | Diplomacy | `eu_walkout` | RBC-UA, European Council | 26–27 Nov 2026 | Verified |
| 10 | Spain sends military unit to Canary Islands (120 UME troops to El Hierro) | `W. EUR` | Disaster | Icon | EuroWeekly, The Corner | 27 Nov 2026 | Verified |
| 11 | NATO scrambles jets; Latvia fires anti-drone (Estonia 6-county UAV alert) | `E. EUR` | Conflict | `baltic_drones` | AA, Odessa Journal | 27 Nov 2026 | Verified |
| 12 | Zelenskyy slams Trump calling Putin 'friend' (warns BBC of grid strikes & delays) | `E. EUR` | Diplomacy | Icon | BBC, Washington Post | 27 Nov 2026 | Verified |
| 13 | Saudi intercepts missiles; Yemen hit kills 11 (Riyadh/Jazan hits; Houthis cite 11 dead) | `M. EAST` | Conflict | `gulf_missiles` | AP, CNN, Arab News | 26–27 Nov 2026 | `[CLAIM]` |
| 14 | Ukraine intel: N. Korea halts Russia arms (HUR says KN-23 aid frozen over rift) | `E. EUR` | Conflict | Icon | Kyiv Independent, NV | 26–27 Nov 2026 | `[CLAIM]` |
| 15 | Gaza strike kills Hamas official Abu Nada (Hamas holds faction talks post-strike) | `M. EAST` | Conflict | Icon | CNN, Arab News, MEE | 26–27 Nov 2026 | Verified |
| 16 | Iraq shuts 2 Kurdistan borders to Syria, Iran (al-Waleed & Sartak Bashta closed) | `M. EAST` | Politics | Icon | Rudaw, Saudi Gazette, OilPrice | 27 Nov 2026 | Verified |
| 17 | F1 Qatar Grand Prix opens at Lusail (Friday practice for penultimate round) | `M. EAST` | Culture | `f1_qatar` | Formula1.com, Gulf News | 27 Nov 2026 | Verified |
| 18 | Asia & EU slam US Section 301 tariff plan (14 economies targeted; up to 20% China) | `E. ASIA` | Trade | Icon | SCMP, USTR | 27 Nov 2026 | Verified |
| 19 | Nikkei +2.1%, Kospi +4.3% in 'Green Friday' (Shanghai +3.7%, Hang Seng +2.1%) | `E. ASIA` | Economy | `asia_rally` | BNN Bloomberg, Business Insider | 27 Nov 2026 | Verified |
| 20 | Hong Kong mourns 168 Tai Po fire dead (anger as staff clear 1st-year flowers) | `E. ASIA` | Culture | Icon | AP, SCMP, The Standard | 27 Nov 2026 | Verified |
| 21 | China drills 800m barge bridge off Fujian (PLA causeway; Taiwan local vote eve) | `E. ASIA` | Conflict | `taiwan_bridge` | Reuters, Taiwan News | 27 Nov 2026 | Verified |
| 22 | Indonesia Bogor mine flood tops 12 dead (rescuers pump 100m West Java shaft Fri) | `SE ASIA` | Disaster | Icon | Washington Post, Al Jazeera | 27 Nov 2026 | Verified |
| 23 | Thailand halts all 4 Bangchak refinery units (Fri safety probe; 7+ injured Thu) | `SE ASIA` | Disaster | `bangkok_refinery` | Bangchak, Nation Thailand, Thai PBS | 27 Nov 2026 | Verified |
| 24 | Myanmar rejects 'inappropriate' ICJ terms (junta balks at Nov 19 genocide verdict) | `SE ASIA` | Diplomacy | Icon | DVB, Inquirer | 26–27 Nov 2026 | Verified |
| 25 | Walmart-backed PhonePe restarts $12B-$15B IPO (eyes early-2027 India listing) | `S. ASIA` | Economy | Icon | Reuters, EPI | 27 Nov 2026 | Verified |
| 26 | Delhi curbs traffic as smog hits 'severe' (PM2.5 >200; court weighs BS-VI ban) | `S. ASIA` | Climate | Icon | Livemint, WION | 27 Nov 2026 | Verified |
| 27 | Bangladesh warns Hasina faces arrest Dec 16 (aides held; Gopalganj curbed) | `S. ASIA` | Politics | `bangladesh_hasina` | Al Jazeera, Hindustan Times | 27 Nov 2026 | Verified |
| 28 | Kenya jails ex-governor Obado 25 years (High Court rules in 2018 murder case) | `S.S. AFR` | Politics | Icon | The Star Kenya, People Daily | 27 Nov 2026 | Verified |
| 29 | DR Congo Ebola outbreak tops 12,021 cases (~5,904 dead; Ituri clashes disrupt aid) | `S.S. AFR` | Health | `drc_ebola` | AA, NPR/KNKX, DRC Health Min. | 27 Nov 2026 | Verified |
| 30 | S. Africa probes pilot capture by DRC rebels (M23-linked group cites South Kivu) | `S.S. AFR` | Conflict | Icon | SABC News, The Citizen | 27 Nov 2026 | `[UNVERIF]` |
| 31 | UN: Sudan famine rising; half shelters shut (FAO/WFP & UNHCR cite 14 states) | `N. AFR` | Health | `sudan_famine` | UN FAO/WFP, UNHCR, Al-Monitor | 27 Nov 2026 | Verified |
| 32 | Egypt probes Cairo Ring Road fire (31 dead; fuel tanker driver detained) | `N. AFR` | Disaster | Icon | CBS News, The Hill | 26–27 Nov 2026 | Verified |
| 33 | Costa Rica bars UN envoy Francesca Albanese (security alert; UN protests) | `LATAM` | Diplomacy | `costa_rica_un` | Al-Monitor, Tico Times | 27 Nov 2026 | `[CLAIM]` |
| 34 | Argentina bans central bank money printing (Congress backs Milei charter curb) | `LATAM` | Economy | Icon | StartupFortune, Bitcoin.com, SANA | 26–27 Nov 2026 | Verified |
| 35 | Overton 5-12 bowls Australia out for 108 (England wins 3rd T20 at Gabba, 2–1) | `OCEANIA` | Culture | Icon | The Guardian, Al Jazeera | 27 Nov 2026 | Verified |
| 36 | SAP probes 'Project Granite' GitHub breach (keys rotated; no client data hit) | `GLOBAL` | Tech | Icon | SecurityWeek, BleepingComputer, CNA | 26–27 Nov 2026 | Verified |
| 37 | New Zealand coalition falls 1 seat short (final Fri tally 65/130; TOP kingmaker) | `OCEANIA` | Politics | `nz_parliament` | The Guardian, NZ Electoral Comm. | 27 Nov 2026 | Verified |
| 38 | UN sees zero 2026 global maritime growth (UNCTAD cites Red Sea & Hormuz stress) | `GLOBAL` | Trade | Icon | UNCTAD, Arab News | 26–27 Nov 2026 | Verified |
| 39 | Earth tops +2°C warming for 7 straight days (EU Copernicus 1st weeklong breach) | `GLOBAL` | Climate | `earth_2c` | EU Copernicus, WAM, MercoPress | 26–27 Nov 2026 | Verified |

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
