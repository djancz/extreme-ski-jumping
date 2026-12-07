# ADR-0011: Rising style corridor — flight as piloting, not parking

- Status: accepted
- Date: 2026-12-07

## Context

The M16 direction is **active flight piloting**: α as a balance meter with wobble crises
and near-still scares, played through the existing keyboard pitch controls. Diagnosis of
the current flight (headless, `realistic`, proto-100):

1. Passive flight (no pitch input) crashes at ~71 m — so flight is not free — but the
   distance-vs-α curve rose **monotonically to the stall edge**: holding the largest
   safe α was always best, and "set α once, then hands-off" (99.4 m) beat a bang-bang
   active pilot (95.3 m). Flight was mechanically "hang at the cliff edge", the opposite
   of piloting: attention was punished, apathy rewarded.
2. The comfort band (constant 36°±10° center) only modulated the wobble oscillator.
   In-band flight was neutral, but nothing _rewarded_ staying in it relative to simply
   maximizing lift, and wobble — the only out-of-band penalty — had been softened in
   M14-era tuning to keep human gates green, so it no longer carried meaningful cost.
3. Keyboard pilots react with ~250 ms delay; at the then-hardcoded 60°/s pitch rate a
   bang-bang controller overshoots by ±15°, and wobble growth punished that overshoot
   asymmetrically — the "active pilot" measurement above was partly a pitch-rate
   artifact, not a skill ceiling.

## Decision

Make the aerodynamic optimum a **moving corridor** the player must track:

- The comfort band center **rises with along-hill progress**: from
  `stability.bandStartCenterDeg` (26°) at the table edge to `comfortCenterDeg` (36°) at
  the HS point, clamped beyond. Rationale: real style rotates into the landing position
  ([~] Funato & Sakurai: body–ski angle ≈ 26° after takeoff → ≈ 36° mid-flight/landing,
  α vs slope ≈ 40°); hanging flat at the table-edge attitude through the whole flight is
  the technique real judges penalize. Provenance: **[approximated]** — the linear
  rise-vs-position schedule is a gameable simplification of the rotation literature.
- The corridor **bites**: outside it, lift scales by `1 − bandLiftLoss·excessLow` and
  drag by `1 + bandDragGain·excessHigh` (excess normalized per 10°); inside it, aero is
  neutral and wobble self-damps (`dampActivePerS` applies only in-band). The distance
  optimum is therefore strictly _inside_ the band — measured on proto-100: riding at
  band+3 gives 94.6 m vs 89.6 m frozen at 26° and 94.3 m frozen mid-band; on Willingen
  and Vikersund the rising ride beats any frozen attitude by 3–26 m.
- Pitch rate became a tuning parameter (`stability.pitchRateDegS`; realistic 45°/s,
  arcade 60°/s) so keyboard-rate dynamics are tunable per profile. 60°/s overshot the
  corridor at 250 ms human delay and re-broke the σ1.2 human gates; 45°/s restored them
  (σ ≤ 2.3 % of K across four hills).
- Recalibration: in-band aero removed the old wobble tax, anchors gained ~+5 m, so
  `dragScale` 1.0 → 1.1 [cal→M16] restored timing sensitivity to ≈ 10 % symmetric
  (±100 ms) and the anchor flights to 95.0 m (proto-100, telemark, f 3.77 s) and
  227.4 m (Vikersund, telemark, f 7.97 s) — both inside the HS±8 % / flight-window
  gates.
- `arcade` keeps the forgiving **static** band (`bandStartCenterDeg = comfortCenterDeg`,
  `bandDragGain = bandLiftLoss = 0`): no corridor to chase, no out-of-band aero bite.
- `SimState.styleBandDeg` exposes the live band center (HUD meter, pilots, prediction),
  and `apps/web/src/game/analysis.ts::predictLandingM` mirrors the corridor formula
  exactly — projection and simulation must never disagree about what the corridor does.
- Bots needed no retune: in-band flight neutralized α noise, leaving timing as the
  distance-spread driver, which matches the M14 difficulty ladder.

## Consequences

- Flight rewards continuous attention: the target moves, low attitudes bleed lift, stall-
  side attitudes bleed drag — "hang at the stall edge" is now dominated by tracking.
- The corridor is x-progress based, so it scales to any hill without per-hill logic
  (hills-stay-data invariant preserved).
- Realism story is honest: rising attitude into landing is what real jumpers do; the
  schedule is flagged as an approximation.
  − Anchors moved (~−12 m on Vikersund) and required a drag recalibration; docs/physics.md
  carries the M16 values.
  − The corridor's benefit on small hills is small in magnitude (proto-100: ~0.3 m vs an
  ideal mid-band ride) — the read needs the HUD α meter to feel like piloting; the
  benefit grows strongly with hill size.
  − Two implementations of the corridor formula exist (sim.ts and analysis.ts) and must be
  kept identical by discipline + the shared unit tests.

## Alternatives considered

- **Pure wobble-crises model** (keep constant band, re-sharpen the wobble penalty):
  rejected — measurement showed wobble-only penalties still left monotonic α leverage;
  crises would feel random, not controllable.
- **Time-based band rise**: rejected — flight time scales superlinearly with hill size;
  an x-progress schedule keeps one parameter set valid from HS20 to flying hills.
- **Direct pitch-to-target (mouse/analogue) piloting**: deferred — the keyboard bang-bang
  path with a 45°/s rate now supports the corridor; an analogue stick can layer on top
  without sim changes.
