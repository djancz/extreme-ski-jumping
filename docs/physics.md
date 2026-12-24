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

| Parameter           | Value                                                 | Notes                                                                                                                                                                |
| ------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mass (athlete+gear) | 73 kg total (65 + 8)                                  | FIS minimums ~ gear 3.5–8 kg; women's weights differ; configurable                                                                                                   |
| Operating α range   | ~10–42°; landing α ≈ 40°                              | **[verified]** α at landing ≈ 40° (review §3); style operates high                                                                                                   |
| Lift area S_L       | 0.36 m² at α ≈ 10° → 0.82 m² at α ≈ 44°               | **[verified-fit]** from L ≈ 80 N (takeoff) → 430 N (landing) at v²q                                                                                                  |
| Drag area S_D       | 0.29 m² at α ≈ 10° → 0.88 m² at α ≈ 44°               | **[verified-fit]** from D ≈ 80 N → 360 N (same source)                                                                                                               |
| Ground effect       | lift ×(1 + 0.6·e^(−gap/3.2 m))                        | **[approximated]** V-close-to-hill lift gain (Seo et al., via review)                                                                                                |
| Instability         | wobble↑ → S_L↓, S_D↑; grows when α above comfort band | **[approximated]** simplified from short/long oscillation research; M16: corridor adds direct out-of-band S_L↓/S_D↑ bite, in-band flight is neutral and self-damping |
| Inrun friction μ    | 0.028–0.045 (speed/gliding dependent) + aero drag     | **[seed]** to hit measured exit speeds                                                                                                                               |
| Takeoff impulse     | Δv up to ~2.5–3.5 m/s mostly vertical-table-normal    | **[approximated]**; timing error scales 1.0 → 0.4                                                                                                                    |

All force anchors: 134 m jump simulation data (Virmavirta 2017; Gardan et al., both in the
Funato & Sakurai 2026 open-access review, §Flight phase): **L ≈ D ≈ 80 N at takeoff,
L ≈ 430 N / D ≈ 360 N at landing**; tangential speed **rises** through flight
(26 → 32 m/s on a large hill). At v = 28 m/s (q ≈ 470 Pa) this implies S_L ≈ 0.6–0.9 m²
at flight α — lift is well below body weight mid-flight; the deficit is carried by the
steep slope-following trajectory (γ ≈ −25…−35°), and the final flare is helped by ground
effect. The earlier v0.1 assumption "S_L ≈ 1.5 m², trim lift ≈ weight" was wrong.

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

**Takeoff** — the push is graded against the ideal point just before the table edge
(press lead distance → timing error Δt; Gaussian τ = 0.15 s [playtest-calibrated
2026-12-07], impulse scale floored at 0.4 as the table above promises). A press
arriving after the edge crossing is graded symmetrically inside a short hold-off
window — skis still touching the table tip, up to 0.2 s and 0.3 m of surface drop —
so late releases degrade smoothly instead of collapsing (pre-2026-12-07 builds turned
every post-edge release into a passive −20 m hop: an invisible cliff). Past the window
(and with no press at all): a weak passive hop — physically honest "no push was
possible any more", never a silent 0 m. Mistimed takeoffs also inject wobble.

**Flight** — full aerodynamics; player drives θ and u targets (rate-limited by
`stability.pitchRateDegS`); wobble dynamics: `da/dt = coupling·(α − α_comfort)·(1 −
damping_input) − natural_decay`. Since M16 the comfort α is a **style corridor** that
rises through the flight with along-hill progress — from `bandStartCenterDeg` (26°) at
the table edge to `comfortCenterDeg` (36°) at the HS point, then held — mirroring the
real style rotation into landing position ([~] Funato & Sakurai: body–ski angle grows
from ≈ 26° after takeoff to ≈ 36° mid-flight/landing; α vs slope reaches ≈ 40°). Inside
the corridor aero is neutral; below it lift scales by `1 − bandLiftLoss·err/10°`, above
it drag scales by `1 + bandDragGain·err/10°`, so the aerodynamic optimum lies _inside
the moving corridor_ and the flight plays as piloting rather than parking at one angle
(ADR-0011). Beyond thresholds: tip-catch probability (deterministic from state, seeded
jitter), stall-like lift collapse at excessive α.

**Landing** — swept contact detection vs landing profile. At first contact evaluate:
slope-relative speed v_rel, trajectory-vs-slope angle mismatch, telemark stance quality
(player `telemark` timing window), postural state → outcome ∈ {telemark, jump-out, fall,
crash} with style deductions fed to scoring. On-surface impulse keeps tangential velocity,
kills normal component (plus restitution≈0, crash if normal component over threshold).

Outcome rule since Phase 7 (critical review P2/P3, `landing.ts`): a **fall** is an impact
beyond `fallNormalMs` (8.5 m/s realistic) or a landing so crooked that the trajectory
mismatch exceeds the angle limit by ≥ 0.06 rad. A _hard_ landing (vn > `telemarkMaxNormalMs`
or mismatch above the limit) is a two-footed **landed** — with or without a telemark press
— exactly as real judging treats it (style deduction, never a fall by itself); earlier
builds turned every hard landing without telemark into a fall, a 100 % fall rate for
anyone skipping the (unexplained) telemark key. The angle limit is calibrated at 25 m/s
(`maxMismatchDeg` 12°) and widens at lower impact speed so the implied normal load stays
constant (vn = v·sin θ), making small hills landable (Rookie Valley lands at ~15 m/s).
Headless gates (`landing-gates.test.ts`): the ideal runner never falls on any catalog
hill; a no-input jump and a perfectly-timed takeoff without flight input stand on every
curated hill. §7 anchors are unaffected (the reference pilot telemarks).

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

Slope-following insight: in a terrain-matched glide the trajectory angle γ settles near
−25…−35° and airspeed approaches the balance of gravity's along-slope component against
drag — around 28–33 m/s for real hills **[verified via measured landing speeds ~30 m/s]**.
This ceiling carries to fictional mega-hills: airspeed does not run away while the jumper
flies in the hill's shadow. Therefore fictional mega-hills behave as _long terrain-matched
glides_: distance is limited by where the landing profile catches the glide line, flight
time grows to tens of seconds, and landing survivability depends on slope-matching, not
raw speed. Hills whose landing profiles flatten faster than the glide line (or descend
slower than it) produce violent catches / huge hang-time and flat-landing consequences —
emergent, not scripted. Any non-real switch (gravityScale…) is explicit config labeled in
UI and excluded from competitive records.

**Phase 8 (2026-12-23).** The Abyss contradicted this section: its slope lay at 20–16°, so
every glide hit it after ~227 m. The giant hills now start at 40° (air opens under the
jumper) and flatten to 29–30° at K (the slope comes back). Measured in Sport: ideal pilot
4 998 m median on HS5000 in ~150 s, 1 009 m on HS1000 in ~30 s. Two data-driven additions
make that possible: `glide` lets the style band settle at the best glide (30°) and rise only
before the landing, and `windZones` places stretches of steady, swinging, rising or sinking
air along the hill.

## 6a. Balance (Sport profile) — Phase 8 and 9, ADR-0017

Profiles with a `balance` block replace the kinematic attitude by a body with inertia. With `e`
the deviation from the trimmed attitude (deg, + leaning back):

`e″ = λ²(q/q₀)·e·((e/s)² − 1)/((e/s)² + 1) − c·e′ + A·pitch + G(q/q₀)(v₀/v)·gust`

λ 1.8 /s, s 4°, c 3 /s, A 75 deg/s², G 18 deg/s² per m/s, v₀ 26 m/s, q₀ = ½·1.25·v₀² Pa — all
[~→cal]. Within ±s the body holds itself, outside it the deviation grows. The trim rotates from
the table into the style band within 0.6 s and follows the steady part of the wind; turbulence
changes the angle of attack only. Balance is lost at 20° over the tips or 17° over the back. A
push mistimed by 100 ms leaves 18 deg/s of rotation (early: forward), enough to leave the
settled zone. At touchdown the unsteadiness `|e + 0.15·e′|` must stay under 7° for a telemark
and under 14° to stand.

Gates (`sport-gates.ts`, run by `cli.ts check`, 40 jumps per pilot and hill; all pass):

| Pilot                          | Target                       | Measured           |
| ------------------------------ | ---------------------------- | ------------------ |
| Ideal                          | never falls, HS −8…+3 %      | 0 % falls, −7…+2 % |
| No input, flying hills         | falls ≥ 80 %                 | 93–95 %            |
| No input, HS120 and larger     | falls ≥ 40 %                 | 43–83 %            |
| Human model (210 ms delay)     | falls ≤ 10 % / 15 % (flying) | 0 %                |
| Casual player (260 ms, coarse) | falls ≤ 15 % / 30 % (flying) | 0–3 % / 0–8 %      |
| Beginner assist, no input      | never falls                  | 0 %                |
| Takeoff ±100 ms                | costs 5–15 %                 | 8 %                |

`realistic`, `arcade` and `extreme` have no such block and are pinned bit for bit by
`profile-freeze.test.ts`.

## 6b. Abilities — Phase 13, ADR-0020

Four traits from −2 to +2 that add up to zero change a copy of the tuning profile, per point
**[~→cal Phase 13]**:

| Trait     | Effect of +1                                                                                  |
| --------- | --------------------------------------------------------------------------------------------- |
| Takeoff   | impulse +3 %                                                                                  |
| Flight    | drag −0.7 %                                                                                   |
| Stability | gust torque and takeoff spin −6 %, settled zone +0.2°, drag −0.5 %                            |
| Landing   | telemark window +0.02 s, steadiness limits +0.5°, impact limits +0.12 m/s, ground effect +6 % |

Measured with paired winds and pilots (50 jumps each): a full trade of two points moves the mean score
by at most about 2 % for a practised keyboard pilot on hills from HS106 to HS240, and by up to 4 % for a
casual one who gives up stability on a flying hill.

## 7. Calibration anchors & status (Milestone 3 deliverables)

Headless sweeps fit [seed] parameters against **[verified]** anchors. Ground truth is the
open-access review Funato & Sakurai (2026) and the measurement/simulation data it cites
(Virmavirta 2017; Gardan et al. 2005; Müller et al. 1995; Colozza 2024; BSD hydropress
inrun measurements).

| Anchor                             | Target / measured                                                             | Status                                                                                                                                                                                                                                                                                       |
| ---------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Normal hill (HS ~100) exit speed   | 24–25.5 m/s (inrun measurements 26.4–27 m/s include ~2 m/s takeoff extension) | **pass** — 25.4 m/s                                                                                                                                                                                                                                                                          |
| Ski flying (HS 235–240) exit speed | 27.5–29.5 m/s ([~] Colozza: K180 28.5 m/s)                                    | **pass** — 28.2 m/s                                                                                                                                                                                                                                                                          |
| Elite distance vs HS               | HS ± ~8 % (world-class ≈ HS ±10 m)                                            | **pass** — 95.0 vs HS 100; 227.4 vs 240 (M16 style-corridor re-anchor: riding the rising corridor lands elite-range distances with telemark; prototype hills' landing zones re-authored 2026-12-07; was +7.9/−4.2 %)                                                                         |
| Flight time HS100 / HS240          | ~3.6–4.9 s / ~6.6–8.6 s (geometry-consistent; real: 134 m ↔ 5.7 s)            | **pass** — 3.77 s / 7.97 s                                                                                                                                                                                                                                                                   |
| Trajectory effective L/D           | ≈ 0.7 (takeoff) → ≈ 1.2 (mid-flight)                                          | **pass** — table band 0.7–1.3                                                                                                                                                                                                                                                                |
| Airspeed through flight            | rises moderately (26 → 32 m/s large-hill example)                             | **pass** — 25.4 → 28.1 (HS100), 28.2 → 32.1 (HS240)                                                                                                                                                                                                                                          |
| Landing α                          | ≈ 40° ski-vs-slope (body-ski system larger)                                   | **pass** — α ≈ 36–41° at landing                                                                                                                                                                                                                                                             |
| Landing normal impact              | telemark absorbs 1.5–3× BW routinely (≈ 4–7 m/s normal load)                  | **pass** — in-hill landings absorb up to vn 6 m/s **as telemarks**; jump-out judged positionally (distance > HS). M5 post-mortem corrected an earlier load-based jump-out misreading that made routine telemark loads impossible                                                             |
| Takeoff timing sensitivity         | ±100 ms → 5–20 % distance swing (real world ±1.5 m typical)                   | **pass** — ≈10 % symmetric (early −9.8 %, late −10.9 %) on proto-100 after the readability calibration 2026-12-07; the M16 corridor removed the old wobble tax, so drag trim was recalibrated (dragScale 1.0→1.1) to keep timing decisive (was ~15 % and cliffed to −98 % on the early side) |
| Hill drop rule (geometry)          | FIS h/n (drop/horizontal to K) ≈ 0.50–0.55 normal hills                       | **pass** — builder gate 0.45–0.62                                                                                                                                                                                                                                                            |

Corrected from v0.1: the old anchors "Flight L/D 2.7–3.7" and "~5.5–6.5 s HS100 flight"
were wrong. 2.7–3.7 is the ski section's Cl/Cd (or early-model trim values), **not** the
trajectory's effective L/D; the chord geometry of real hills (≈ 1.1–1.3 km flight over
~115 m drop) is incompatible with 5.5+ s at ~25 m/s. See review §Flight phase and
docs/hills/hill-catalog.md.

Gate: all anchors pass within stated bands under `realistic` before Phase-1 exit
(docs/roadmap.md M3). Regression = CI failure (`node packages/headless/src/cli.ts check`).

## 8. References (research basis)

- Funato & Sakurai (2026), _Fundamentals of Biomechanics in Ski Jumping: Narrative
  Review_ (StatPearls, open access CC BY) — primary calibration source: L ≈ D ≈ 80 N at
  takeoff → L ≈ 430 N / D ≈ 360 N at landing; speed rises 26 → 32 m/s through flight;
  landing α ≈ 40°; ground-effect lift near the hill; inrun measurements 26.4–27 m/s.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC13341929/
- Virmavirta (2017), _Aerodynamics of Ski Jumping: A Review_ (reprinted Human
  Kinetics & Sport 25(2)) — force magnitudes, landing forces 1.5–3× BW, jump-out landings
  > 2.5× BW. https://doi.org/10.1515/hujmp-2017-0006
- Gardan, Tarbod & Comnopoulos (2005), _Back calculation of ski-jumper forces from flight
  positions_ — effective trajectory L/D ≈ 0.7 → 1.2 (via Funato 2026 §Flight phase).
- Müller et al. (1995), _Numerical evaluation of the flight mechanics and trajectory of a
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

Status: the S_L/S_D tables are fitted to the review's published force magnitudes
(Milestone 3, December 2026). Remaining open items for later milestones: hill-specific
wind profiles, suit-elasticity effects, junior/rookie speed scaling.
