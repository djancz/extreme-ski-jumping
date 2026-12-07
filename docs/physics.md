# ESJ Physics Model

Version 0.1 · Scope: `@esj/sim` · Companion to ADR-0002, ADR-0007

> Provenance flags used throughout: **[verified]** = supported by published
> measurement/competition data, **[approximated]** = reconstructed from standard rules or
> typical values, **[seed]** = initial guess for Milestone-3 calibration, not yet fitted.

## 1. Formulation

Planar (2-D vertical plane) point-mass dynamics — the standard formulation in ski jumping
research. State: position (x downhill, y up), velocity, attitude {torso pitch θ, V-open
fraction u ∈ [0,1], arm tuck, telemark flag}, stability oscillator {amplitude a, rate}.

```
m·dv/dt = m·g + F_aero + F_contact
F_aero  = ½·ρ·|v_air|²·( S_L·n̂_air − S_D·v̂_air )     (lift ⊥ relative wind, drag ∥ −v_air)
v_air   = v − wind(x, y, t)
```

**Angle of attack α**: angle between the relative-wind direction and the effective chord
(blend of torso line and ski line — simplified classic "body–ski angle" definition).
S_L (lift area) and S_D (drag area) are tabulated functions of α, V-open u, and wobble a.
Lift/drag areas (S·C products, m²) are used directly following the wind-tunnel literature
convention.

**Air density ρ**: ISA model from altitude & temperature (`@esj/shared` `airDensity`)
**[verified]** model.

## 2. Parameter sets

### Athlete **[approximated unless noted]**

| Parameter             | Value                                                   | Notes                                                              |
| --------------------- | ------------------------------------------------------- | ------------------------------------------------------------------ |
| Mass (athlete+gear)   | 73 kg total (65 + 8)                                    | FIS minimums ~ gear 3.5–8 kg; women's weights differ; configurable |
| Operating α range     | ~15–35°                                                 | **[verified]** typical flight posture range from research          |
| Lift area S_L at trim | ~1.35–1.65 m² at α 20–30°                               | **[seed]** must yield L ≈ weight at 25–29 m/s                      |
| Drag area S_D         | ~0.35–0.50 m²                                           | **[seed]** target flight L/D 2.7–3.7 **[verified range]**          |
| Instability           | wobble↑ → S_L↓, S_D↑, grows when α outside comfort band | **[approximated]** simplified from short/long oscillation research |
| Inrun friction μ      | 0.028–0.040 (speed/gliding dependent) + aero drag       | **[seed]** to hit measured exit speeds                             |
| Takeoff impulse       | Δv up to ~2.5–3.5 m/s mostly vertical-table-normal      | **[approximated]**; timing error scales 1.0 → 0.4                  |

Operating sanity: at v = 27 m/s, ρ = 1.25, q = ½ρv² ≈ 456 Pa; trim lift ≈ 716 N
requires S_L ≈ 1.57 m² — self-consistent with elite glide at (near-)terminal speed
(see §6).

### Tuning profiles (ADR-0007)

| Profile   | S_L/S_D scaling                                                        | Gusts        | Takeoff window         | Notes                        |
| --------- | ---------------------------------------------------------------------- | ------------ | ---------------------- | ---------------------------- |
| realistic | 1.0 (calibrated)                                                       | 1.0          | ~ ±100 ms skill window | calibration gates below      |
| arcade    | ×1.08 lift, ×0.9 drag                                                  | ×0.5         | ×1.6 wider             | forgiveness, not cheating    |
| extreme   | per-hill configs; optional switches: gravityScale (≥0.2), densityScale | user-defined | wider                  | labels every deviation in UI |

## 3. Jump phases

**Inrun** — constrained motion along the inrun polyline: gravity tangential minus friction
μ(v) and small aero; crouch posture lowers μ and drag slightly and arms the takeoff
charge. Exit speeds are a calibration gate, not an input.

**Takeoff** — window centered just before the table edge (distance-based, timing-error
Δt). Impulse magnitude = f(charge, timing-error); mistimed takeoffs reduce impulse and
inject wobble amplitude. Too-late takeoff produces a low "table-scrape" launch; missed
window still yields a weak passive hop (never a silent dead-flat launch).

**Flight** — full aerodynamics; player drives θ and u targets (rate-limited); wobble
dynamics: `da/dt = coupling·(α − α_comfort)·(1 − damping_input) − natural_decay`.
Beyond thresholds: tip-catch probability (deterministic from state, seeded jitter),
stall-like lift collapse at excessive α.

**Landing** — swept contact detection vs landing profile. At first contact evaluate:
slope-relative speed v_rel, trajectory-vs-slope angle mismatch, telemark stance quality
(player `telemark` timing window), postural state → outcome ∈ {telemark, jump-out, fall,
crash} with style deductions fed to scoring. On-surface impulse keeps tangential velocity,
kills normal component (plus restitution≈0, crash if normal component over threshold).

**Outrun** — braking friction + drag; crash state = tumbles with high drag until stop.
Finish event at speed < 0.5 m/s or outrun end.

**Distance measurement** — arc length along the landing profile from table edge to first
contact **[verified method]** (matches real judging).

## 4. Numerics

- Fixed tick 240 Hz; RK-style substeps dt ≤ 4 ms; adaptive substep when v·dt exceeds a
  fraction of local profile feature size (extreme hills, high-speed landings).
- Research basis: published sims report ≤ 0.1 m trajectory error at 10 ms integration —
  our substeps are finer **[verified claim from literature]**.
- `assertFinite` guards at every phase transition; fuzz harness asserts no tunneling
  (landing must register within 0.5 m of true surface crossing).

## 5. Wind

`wind(x, t) = base + crosswind + fractal-noise gusts (seeded)`; spatial variation along
the hill **[verified phenomenon]**; gate readout mirrors real measurement practice
(approx. seconds before arrival at a measurement point) **[approximated]**. Competitive
fairness modeled after published wind-compensation research (see references).

## 6. Extreme hills — honest behavior

Terminal-glide insight: trim lift ≈ weight caps airspeed at
v* = √(2mg/(ρ·S_L)) ≈ 28–31 m/s **[derived from verified posture/density ranges]**.
Real ski flying already runs near this ceiling. Therefore fictional mega-hills behave as
_long terrain-matched glides_: distance is limited by where the landing profile catches
the glide path, flight time grows to tens of seconds, and landing survivability depends
on slope-matching, not raw speed. Hills whose profiles descend faster than the
~16° glide angle (atan drag/lift) produce huge hang-time and violent flat-landing
consequences — emergent, not scripted. Any non-real switch (gravityScale…) is explicit
config labeled in UI and excluded from competitive records.

## 7. Calibration plan (Milestone 3 deliverables)

Headless sweeps fit [seed] parameters against **[verified]** anchors:

| Anchor                             | Target                  | Source class                      |
| ---------------------------------- | ----------------------- | --------------------------------- |
| Normal hill (HS ~100) exit speed   | 24–25.5 m/s             | broadcast/inrun measurements      |
| Large hill (HS 130–140) exit speed | 25.5–27 m/s             | broadcast/inrun measurements      |
| Ski flying (HS 235–240) exit speed | 27.5–29.5 m/s           | broadcast/inrun measurements      |
| Elite input distance vs HS         | HS ± ~8 %               | competition results               |
| Flight time HS100 / HS240          | ~5.5–6.5 s / ~6.5–7.5 s | competition results               |
| Flight L/D                         | 2.7–3.7                 | wind-tunnel/simulation literature |

Gate: all anchors pass within stated bands under `realistic` before Phase-1 exit
(docs/roadmap.md M3). Regression = CI failure.

## 8. References (research basis)

- Müller et al., _Numerical evaluation of the flight mechanics and trajectory of a
  ski-jumper_ — inrun+flight modeling, 1995-lineage model.
  https://link.springer.com/article/10.1007/bf00046604
- Müller/Schwameder-lineage computer models (CERN-hosted overview of the Salzburg model).
  https://cds.cern.ch/record/1000275/files/p269.pdf [cite-by-link; ISB 2005 abstract:
  https://media.isbweb.org/images/conf/2005/abstracts/0387.pdf]
- _Individual flight styles in ski jumping_ (Journal of Biomechanics) — integration ≤ 0.01 s
  → < 0.1 m trajectory error. https://sciencedirect.com/science/article/pii/S0021929004002830
- _Flight style optimization in ski jumping on normal, large, and ski flying hills_
  (Journal of Biomechanics 2013) — force formulation with m ≈ 72 kg.
  https://sciencedirect.com/science/article/pii/S0021929013005733
- _Aerodynamics of ski jumping: experiments and CFD simulations_ — lift/drag **areas**
  tabulated over flight. https://link.springer.com/article/10.1007/s00348-006-0213-y
- _Wind and fairness in ski jumping: a computer modelling analysis_ (2018) — wind-compensation
  modeling. https://pubmed.ncbi.nlm.nih.gov/29803308/
- _Influence of suit size and air permeability on performance in ski jumping_ — modern
  point-mass modeling context. https://pmc.ncbi.nlm.nih.gov/articles/PMC12611860/
- Lorenzetto & Štrogl (2008), _Computer simulation of ski jumping_, Proc. IMechE Part D —
  simulation with real-hill validation. **[citation from prior knowledge — verify
  metadata before quoting]**

Fit target: our S_L/S_D tables will be shaped to reproduce these works' published
lift/drag-area magnitudes once retrieved during calibration (Milestone 3, internet
available at implementation time).
