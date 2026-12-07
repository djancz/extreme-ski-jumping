# ADR-0010: Readable-but-honest takeoff timing (τ = 0.15 s, impulse floor, late hold-off)

- Status: accepted
- Date: 2026-12-07

## Context

A playtest (2026-12-07) put unreadable takeoff timing at the top of the defect list.
Headless measurement confirmed three stacked defects in the `realistic` profile:

1. The Gaussian timing curve (τ = 0.085 s) gave 90 % push quality only within ±25 ms
   (±0.7 m at 26 m/s) — a precision keyboard players cannot perceive — while ±100 ms
   already cost −20 m.
2. An early release degraded with an uncapped Gaussian tail: ~2 m before the ideal
   point quality collapsed to ~0.01 and the jump ended in a 0.3 m hop-down — a cliff,
   not a skill gradient.
3. The takeoff press was only recorded before the edge crossing; every release even a
   few milliseconds late silently became the passive hop (q = 0.35, −20 m) with no
   feedback explaining why.

Defects 2 and 3 also violated `docs/physics.md`, which already promised "timing error
scales 1.0 → 0.4" and "±100 ms → 5–20 % distance swing". What remained was a
realism-balance question: how much forgiveness the core takeoff gets. The answer here is
**readable but honest**.

## Decision

- `realistic` timing tolerance widened τ 0.085 → 0.15 s; `arcade` widened 0.14 → 0.20 s
  so it remains the forgiving profile.
- Pressed takeoffs carry an impulse-quality floor of 0.4 (`takeoff.minQuality`, per the
  documented model): the worst graded press costs ~−15 m, never 0 m.
- Late presses are captured through a short **hold-off window** after the edge crossing:
  the skis stay on the table-tip surface (legs push from it) and the push resolves
  graded by elapsed time, bounded by min(0.2 s, 0.15 m surface drop). Physically this is
  the moment legs can still extend against the hill; past it only the honest passive
  hop remains. Early and late penalty curves are now symmetric.
- The player can _see_ all of it: a takeoff gate (posts + line) exactly at the profile's
  ideal release point pulsing on approach, instant post-takeoff flash
  ("✗ late takeoff · +128 ms · 35 % push"), rails + distance ticks on the slope, and a
  landing attribution card ranked by impact.
- Bot `timingSigmaM` scaled ×1.7 to keep the measured skill ladder's distance spread
  (verified per-bot σ on proto-100/Willingen matches pre-change values).

## Consequences

- Calibration anchors (ideal-timing jumps) are untouched; `cli.ts check` passes; the
  documented ±100 ms sensitivity band still holds (now ≈11 %, symmetric).
- The skill ceiling stays meaningful: −4 m at ±50 ms, −13 m at ±100 ms — mastery of the
  gate is still how you win, but mistakes now cost what the player can see coming.
- τ and the hold-off bounds are playtest-calibrated tuning [seed→playtest], not measured
  FIS data; physics.md carries provenance. Re-check them against a playtest before
  touching them again.
- The presentation feedback spine (gate → flash → attribution) is now part of the hard
  causal-loop requirement: any future takeoff model change must keep all three honest.
