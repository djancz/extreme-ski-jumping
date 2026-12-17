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

## Still planned (research done, implementation deferred)

| Hill                   | Location         | Category   |      HS |      K | Note                                         |
| ---------------------- | ---------------- | ---------- | ------: | -----: | -------------------------------------------- |
| Lysgårdsbakken         | Lillehammer, NOR | Large      |     140 |    123 | HS/K verified; awaiting visual identity pass |
| Gross-Titlis-Schanze   | Engelberg, SUI   | Large      |     140 |    125 | HS verified (FIS calendar)                   |
| Malinka                | Wisła, POL       | Large      |     134 |    120 | HS verified (FIS calendar)                   |
| Heini-Klopfer-Schanze  | Oberstdorf, GER  | Ski flying |     235 |    200 |                                              |
| Čerťák (mamut)         | Harrachov, CZE   | Ski flying |     210 |    185 |                                              |
| Ruka                   | Kuusamo, FIN     | Large      |     142 |    120 | wind-factor sheet anchor [V]                 |
| Normal hills at venues | various          | Normal     | ~94–106 | ~90–95 | per-venue research needed                    |

## Fictional / extreme hills (designed for the game)

| Hill                |   HS | Concept                                       | Honest physics note                             |
| ------------------- | ---: | --------------------------------------------- | ----------------------------------------------- |
| Rookie Valley       |   20 | First-ever jump; teaches takeoff; flight ~1 s | fully feasible                                  |
| Alpine Monster      |  350 | Beyond ski flying; steep forgiving landing    | near-feasible; landing speed extreme            |
| Gravity's Edge      |  500 | Cliff-line takeoff, glacier landing           | flight ~25 s; terrain-matched glide             |
| The Leviathan       |  750 | Two-mountain crossing over a fjord            | terminal-glide-limited flight                   |
| The Kilometer       | 1000 | The mythical 1 km barrier challenge           | flight ~60 s+; landing must slope-match glide   |
| Beyond Human Limits | 2000 | Volcanic caldera leap                         | survival depends on profile design              |
| The Abyss           | 5000 | Spec-named mega-leap into fog                 | open-air physics display; crash-prone by design |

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
2. Inrun LENGTH is not a distance knob in this sim (+4 m left exit speed
   unchanged and shortened the jump — honest negative result). Inrun ANGLE is
   (≈ +4.5 % distance and +0.55 m/s exit per +1°).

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
