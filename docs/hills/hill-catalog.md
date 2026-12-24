# Hill Catalog

Version 0.2 (2026-12-07 Phase-2 research pass) · Data source of truth for `@esj/hills`

**Provenance legend:** **[V]** verified from published competition results/official
specifications · **[~]** approximated from standard hill-design rules or typical values ·
**[s]** seed (game calibration). HS = hill size, K = construction point (both in meters,
measured along landing curve from table edge).

## Implemented real-world hills

Research pass 2026-12-07. HS/K sources: FIS 2025-26 World Cup calendar competition
references (per-event FIS result PDFs), national-Wikipedia hill infoboxes (de/pl/en),
Four Hills venue specifications. Geometry/altitude/wind are design-rule reconstructions
**[~]** (see rules below), each validated headless: σ1.2 keyboard-human median lands
within ±3 % of K with ≥96 % clean landings, and the ideal pilot exits in the category
speed band (normal 24–25.5, large 25.5–27.5, flying 27.5–29.5 m/s).

| Hill                            | Location                    | Category   |  HS |   K | HS/K prov. | Venue notes                                                        |
| ------------------------------- | --------------------------- | ---------- | --: | --: | ---------- | ------------------------------------------------------------------ |
| Letalnica bratov Gorišek        | Planica, SLO                | Ski flying | 240 | 200 | [V]        | calmer valley air [~]                                              |
| Vikersundbakken                 | Vikersund, NOR              | Ski flying | 240 | 200 | [V]        | profile calibrated 2026-12-07: elite lands 239.4 m                 |
| Kulm (Tauplitz)                 | Bad Mitterndorf, AUT        | Ski flying | 235 | 200 | [V]        | exposed, gusty [~]; K200/HS235 since 2014 renovation               |
| Mühlenkopfschanze               | Willingen, GER              | Large      | 147 | 130 | [V]        | largest Großschanze; wind-factor sheet anchor 11.70 [V]; gusty [~] |
| Große Olympiaschanze            | Garmisch-Partenkirchen, GER | Large      | 142 | 125 | [V]        | Neujahrsspringen                                                   |
| Paul-Ausserleitner-Schanze      | Bischofshofen, AUT          | Large      | 142 | 125 | [V]        | Four Hills final                                                   |
| Wielka Krokiew                  | Zakopane, POL               | Large      | 140 | 125 | [V]        | natural hill, no tower; site ~1050 m → thin air [V]                |
| Schattenbergschanze             | Oberstdorf, GER             | Large      | 137 | 120 | [V]/[~]    | K120 per current infobox (some tournee pages say K125)             |
| Ōkurayama                       | Sapporo, JPN                | Large      | 137 | 123 | [V]/[~]    | cold (−8 °C [~]) settled air; K123 [~] (two configs published)     |
| Holmenkollbakken                | Oslo, NOR                   | Large      | 134 | 120 | [V]        | coastal fjord breezes [~]                                          |
| Salpausselkä                    | Lahti, FIN                  | Large      | 130 | 116 | [V]        | dense cold air [~]                                                 |
| Bergiselschanze                 | Innsbruck, AUT              | Large      | 128 | 120 | [V]        | Inn-valley tailwind gusts [~]                                      |
| Local Training Hill (proto-100) | —                           | Normal     | 100 |  90 | [s]        | calibration prototype (docs/physics.md §7 anchors)                 |
| Rookie Valley                   | —                           | Training   |  20 |  18 | [s]        | first-jump teaching hill                                           |

Corrections found during this pass (old v0.1 table was wrong): **Willingen is K130, not
K145**; **Zakopane is K125, not K120**; Sapporo's large hill is **Ōkurayama HS137**
(Ōyama is the old 70 m hill); **Lahti K116**, not K120. These matter: distance points and
wind compensation both key off K.

### Wind compensation factors

`@esj/scoring` applies published sheet factors where verified (Willingen HS147 → 11.70,
K120-class sheets → 11.70, K125 → 10.80, normal hills 8.00 [V]) and interpolates [~] in
between; values beyond K130 are capped, not invented. Per-event jury sheets for the other
hills are downloadable FIS PDFs — replacing the remaining interpolations is a tracked
follow-up (roadmap Phase 2).

### Phase 8 additions (2026-12-23)

Source: the FIS homologation database (fis-ski.com → Ski Jumping → Homologations), whose data
rows print HS, K, gate and wind factors, h/n, α and β, and whose certificates (PDF) add the full
profile. Used from it **[V]**: HS, K, wind factor, inrun angle γ, transition radius r₁, table
angle α and length t. The start gate gives the certificate's v₀ at the table edge (flying hills:
28.1 m/s instead of 30, the band this game's ski flying is calibrated to).

| Hill                              |  HS |   K | Certificate | Wind factor | Ideal jump (Sport) |
| --------------------------------- | --: | --: | ----------- | ----------: | -----------------: |
| Horečky, Frenštát (CZE)           | 106 |  95 | 380/CZE     |        8.00 |              103 m |
| Malinka, Wisła (POL)              | 134 | 120 | 106/POL     |       10.80 |              128 m |
| Ještěd A, Liberec (CZE)           | 136 | 120 | 44/CZE      |       10.44 |              130 m |
| Gross-Titlis, Engelberg (SUI)     | 140 | 125 | 117/SUI     |       10.44 |              134 m |
| Lysgårdsbakken, Lillehammer (NOR) | 140 | 123 | 303/NOR     |        9.90 |              133 m |
| Rukatunturi, Ruka (FIN)           | 142 | 120 | 61/FIN      |       11.70 |              133 m |
| Heini Klopfer, Oberstdorf (GER)   | 235 | 200 | FLY1/GER    |       14.40 |              228 m |
| Čerťák, Harrachov (CZE)           | 210 | 185 | none valid  |         [~] |              202 m |

**The landing curves stay approximations [~].** The certified shape (almost flat under the
table, steepest at P, flattening through K) was built and flown first; K landed within 1 m of the
certificates. But the game's aerodynamics are calibrated on the simplified parabola: on the real
shape every profile overshot HS by 9–25 %, and at lower gates the flight either clipped the knoll
or rode the ground effect far past HS, with nothing in between. Using real landing profiles needs
an aerodynamic recalibration of all hills. Until then the parabola is tuned per hill, like the
first ten.

Harrachov's flying hill has no valid certificate, so its geometry is a reconstruction and it
carries no wind factor of its own. Vikersund keeps its profile (it is a calibration anchor); its
HS, K and wind factor were re-checked against certificate FLY4/NOR.

### Venues (Phase 12)

`packages/hills/src/venues.ts` places the twenty real hills on the map. Bearing and table edge come
from the mapped outlines of the inruns in OpenStreetMap **[~]** (some tens of metres), checked against
the elevation model: in every case the mapped start lies higher than the run-out. Landmark coordinates
come from Wikipedia and Nominatim; two churches and the Lahti masts are placed by eye **[~]**. Inrun
types, tree lines, forest shares and town outlines are estimates **[~]**. None of it reaches the
simulation.

## Still planned (research done, implementation deferred)

| Hill                   | Location | Category |      HS |      K | Note                      |
| ---------------------- | -------- | -------- | ------: | -----: | ------------------------- |
| Normal hills at venues | various  | Normal   | ~94–106 | ~90–95 | per-venue research needed |

## Fictional / extreme hills (designed for the game)

Shipped:

| Hill          |   HS | What makes it special                                    | Physics                |
| ------------- | ---: | -------------------------------------------------------- | ---------------------- |
| Rookie Valley |   20 | First-ever jump; teaches the takeoff; flight ~1 s        | honest                 |
| Moon Base     |   60 | Slow, high and long flight under a glass dome            | gravity ×0.35, labeled |
| Ice Floe      |   70 | Glazed inrun (μ 0.012), run-out on the frozen sea        | honest                 |
| Windy Alley   |   80 | Headwind, tailwind, headwind in a canyon                 | honest, wind zones     |
| The Volcano   |  110 | Rising air over hot vents lifts the jumper in mid-flight | honest, wind zone      |
| The Kilometer | 1000 | The 1 km barrier, ~30 s in the air                       | honest, wind zones     |
| Mont Blanc    | 2000 | Thin air of 4 807 m, warm rising wind, ~50 s             | honest, wind zones     |
| K2            | 3200 | The wildest wind, 8 611 m, ~60 s at up to 210 km/h       | honest, wind zones     |
| The Abyss     | 5000 | Endurance: ~150 s of calm and wild stretches             | honest, wind zones     |
| Mount Everest | 8849 | A metre of jump per metre of altitude, ~165 s            | honest, wind zones     |

The three summits (Phase 9) are made-up hills on real mountains. Real are the summit altitudes
and the air density that follows from them (0.75, 0.47 and 0.45 kg/m³; the summit's air is used
all the way down, [~]). Sources: Mont Blanc 4 807.47 m, survey announced 14 October 2026
(euronews.com, iloveski.org); K2 8 611 m, its north side more than 3 200 m above the glacier
(en.wikipedia.org/wiki/K2) — the hill size is that number; Everest 8 848.86 m, China–Nepal survey
of December 2020 (nationalgeographic.com). Geometry is matched to the terminal glide.

Ideas not built: Alpine Monster HS350, Gravity's Edge HS500, The Leviathan HS750, Beyond Human
Limits HS2000.

Names/sizes are proposals. Extreme hills use the `extreme` tuning profile; any deviation
switch (gravity/density scale) is displayed on the hill card. See docs/physics.md §6 for
why these behave as terrain-limited glides rather than ballistic missiles.

## Hill construction rules (approximation engine for missing data)

Where official profile geometry is unpublished (nearly always), profiles are reconstructed
with documented rules — all **[~]**, each stored in the hill definition with provenance:

- Inrun inclination 25° (K90) → 28° (K200) interpolated by K; length tuned per hill so the
  ideal pilot's exit speed lands in the category band (normal 24–25.5, large 25.5–27.5,
  flying 27.5–29.5 m/s). Friction μ 0.05 (large/normal) / 0.042 (flying) [s].
- Transition arc radius ≈ 0.73·K (consistent with K100 ≈ 68–75 m, K120 ≈ 92 m).
- Takeoff table 9.7–11° (FIS ICR constraint [V]); table length ~6–7 m.
- Landing profile: parabola anchored at table edge, breakover 28°(K90)→36°(K200), slope
  passing the target landing angle at the K-point — starting from 24.5°(K90)→30°(K200)
  and tuned ±2° per hill until the σ1.2 keyboard-human median lands within ±3 % of K
  (2026-12-07 validation of the ten new real hills: all converged within +0.5…+2.2° of
  the rule). The **verified anchor** this fits is elite landing distance vs HS
  (world-class lands HS ± ~10 m).
- K-point and HS are honored as _given values_ [V] — profile is fitted to pass through
  them, not the other way around.
- Venue wind regimes (base headwind, crosswind, gustiness) are typical-value seeds [~];
  per-jump conditions are randomized from them, and the ruleset compensates per sheet.

## Procedural generation (M39, 2026-12-17)

The construction rules above are executable: `@esj/hills` `generateHill(seed)`
is a pure, deterministic factory for **fictional** hills (`proc:<seed>`,
provenance `seed`, never a `scoring.windFactorHeadMs` claim). K is sampled
95–200 — strictly INSIDE the documented rule anchors, never extrapolated —
and every jitter envelope is measured from the hand-authored catalog
(the generator's header comment cites each source). The seed travels inside
the hill id, so a replay or a shared seed rebuilds the exact same hill.

**Measured behavior** (M39 research; reproducible with
`node packages/headless/src/cli.ts gen --count 60`): a σ1.2 keyboard-human
sweep over 60 generated hills (540 jumps) shows **0 crashes, 0
no-finishes**, exit speeds 25.5–28.5 m/s (inside the catalog's large/flying
bands) and per-hill landing-median scatter ≤ 9.3 % of K (p90 7.3). Two
findings shaped the design:

1. The catalog's K-point angles do NOT follow the linear rule line in between
   its anchors — measured deviations: +0.0° at K90 (proto-100) and K200
   (kulm/planica/vikersund), +2.0…+3.1° at K116–K130 (the M11-validated
   generation). Generated hills follow that catalog **center hump ±0.75°**;
   sampling around the straight line instead scattered medians by ±17 %.
2. Inrun ANGLE moves the distance by ≈ +4.5 % and the exit speed by +0.55 m/s per +1°. Inrun
   LENGTH does as well: 1.0–3.0 m of distance per metre (Phase 18, ADR-0021). The sweep of M39 found
   no effect, because it changed hills the runner had already built.

Generated hills are **sandbox-only**: record boards, tournaments, career and
multiplayer stay on curated catalog hills, and the mp server structurally
refuses `proc:` ids (`unknown-hill` refusal, pinned by a resim test).

### Calibration pass (research deliverable, not yet in-game)

Pure data cannot guarantee K placement: the centering offset also co-varies
with the wind/air regime (the catalog's per-hill wind tuning is why its
hand-authored angles differ). `@esj/headless` `calibrateGeneratedHill(seed)`
therefore applies the documented fit methodology by machine — σ1.2 protocol
median, K-point angle first (±2° cap), inrun angle as the second knob when
the knoll breakover bounds the search, profile invariants pinned throughout.
Measured: 49/60 hills converge inside ±2 % of K (p50 1.1 %, p90 2.9 %,
worst 6.6 % — outliers need angle combinations the catalog-derived invariants
deliberately forbid); tuned exit speeds stay 25.5–28.5 m/s. Calibrated
definitions are deterministic per platform but the TUNED DEFINITION — not the
bare seed — is what a calibration run should share. Wiring this into an
interactive hill editor is the remaining Phase-6 slice.

## Implementation status

Implemented: proto-100, Rookie Valley, Vikersund HS240, the ten verified World Cup hills
above (2026-12-07), and a synthetic HS5000 stress-test hill (fuzzing/tunneling coverage).
Every catalog hill is built, validated, and human-band-tested by
`packages/hills/src/build.test.ts` iterating `HILL_CATALOG`.
