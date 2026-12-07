# ADR-0007: Sim-leaning core with assists and tuning profiles

- Status: accepted
- Date: 2026-12-07

## Context

One engine must serve believable real-hill jumping (calibrated to real-world data),
beginners, and physically absurd fictional hills — without forking the codebase into
"real mode" and "arcade mode" implementations.

## Decision

A single physics core, calibrated against published research and real competition data,
with three orthogonal adjustment surfaces:

1. **Tuning profiles** (`realistic` | `arcade` | `extreme`): coefficient-table scaling,
   wind aggressiveness, optional non-realistic global switches (e.g. gravity scale for
   extreme hills). Every deviation from `realistic` is explicit in config and shown in UI.
2. **Assist levels**: takeoff-timing guide, stability damping, landing helper — from
   `full` to `off`, affecting only input interpretation and disturbance magnitudes, never
   hidden physics.
3. **Rulesets**: full FIS-style scoring vs simplified scoring per mode (spec §11).

Competitive records are only accepted under `realistic` + versioned rulesets; sandbox and
extreme records are stored separately and clearly labeled.

## Consequences

- One codebase, one test suite, data-driven differences — hill and mode count don't
  multiply implementation.
- We must maintain the honest labelling discipline everywhere records are shown.
