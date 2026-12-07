# Hill Catalog

Version 0.1 · Data source of truth for `@esj/hills`

**Provenance legend:** **[V]** verified from published competition results/official
specifications · **[~]** approximated from standard hill-design rules or typical values ·
to be refined per-hill during Phase 2 research passes. HS = hill size, K = construction
point (both in meters, measured along landing curve from table edge).

## Real-world hills (planned catalog — Phase 2)

| Hill                          | Location                    | Category   |   HS |     K | Provenance                    |
| ----------------------------- | --------------------------- | ---------- | ---: | ----: | ----------------------------- |
| Letalnica                     | Planica, SLO                | Ski flying |  240 |   200 | [V]                           |
| Vikersundbakken               | Vikersund, NOR              | Ski flying |  240 |   200 | [V]                           |
| Heini-Klopfer-Schanze         | Oberstdorf, GER             | Ski flying |  235 |   200 | [V]                           |
| Kulm                          | Bad Mitterndorf, AUT        | Ski flying |  235 |   200 | [V]                           |
| Čerťák (mamut)                | Harrachov, CZE              | Ski flying |  210 |   185 | [V]                           |
| Mühlenkopf                    | Willingen, GER              | Large      |  147 |   145 | [V]                           |
| Große Olympiaschanze          | Garmisch-Partenkirchen, GER | Large      |  142 |   125 | [V]                           |
| Paul-Außerleitner-Schanze     | Bischofshofen, AUT          | Large      |  142 |   125 | [V]                           |
| Wielka Krokiew                | Zakopane, POL               | Large      |  140 |   120 | [V]                           |
| Lysgårdsbakkene               | Lillehammer, NOR            | Large      |  140 |   120 | [V]                           |
| Ōyama                         | Sapporo, JPN                | Large      |  137 |   132 | [V]                           |
| Schattenberg                  | Oberstdorf, GER             | Large      |  137 |   125 | [~]                           |
| Holmenkollbakken              | Oslo, NOR                   | Large      |  134 |   120 | [V]                           |
| Salpausselkä                  | Lahti, FIN                  | Large      |  130 |   120 | [V]                           |
| Bergisel                      | Innsbruck, AUT              | Normal     |  128 |   120 | [V]                           |
| Local training hill (proto)   | —                           | Normal     |  100 | 90–95 | [~] calibration prototype     |
| Normal hills at flying venues | Planica/Vikersund/Harrachov | Normal     | ~106 |   ~95 | [~] per-venue research needed |

Elevation, inrun geometry details (angle/length/transition radius), outrun lengths and
visual landmarks are per-hill research tasks in Phase 2 — recorded here with provenance
before implementation.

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

- Inrun inclination 24–26° modern / up to 35–38° older hills; length scaled to category.
- Transition arc radius ≈ 0.73·K (consistent with K100 ≈ 68–75 m, K120 ≈ 92 m).
- Takeoff table 9.7–11° (FIS ICR constraint [V]); table length ~6–7 m.
- Landing profile: parabola anchored at table edge, curvature chosen so the slope passes
  the target landing angle at the K-point distance; outrun flattens from the HS region.
  **Revised 2026-12-07:** the prototype hills are authored flatter (24.5°/30° at K) than
  the originally assumed ~31–35.5°, because the _verified_ anchor is elite landing
  distance vs HS (world-class lands HS ± ~10 m) — the calibrated flight model lands
  elite jumps at HS−3.6/HS−0.3 on the flatter shape and overshoots (+7.9 %) on the
  steeper reconstruction. Published slope angles are profile reconstructions [~]
  anyway; Phase 2's real-hill research pass replaces parametric shapes with measured
  profiles and re-derives this rule from data.
- K-point and HS are honored as _given values_ [V] — profile is fitted to pass through
  them, not the other way around.

## Implementation set (Milestones 2–3)

For prototype/calibration we implement four representatives first: local training hill
HS100 [~], Rookie Valley HS20, a Vikersund-style HS240 [~ profile, V sizes], and a
synthetic HS5000 stress-test hill (fuzzing/tunneling coverage).
