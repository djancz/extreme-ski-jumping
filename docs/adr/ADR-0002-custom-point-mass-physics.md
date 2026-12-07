# ADR-0002: Custom point-mass physics simulation (no rigid-body engine)

- Status: accepted
- Date: 2026-12-07

## Context

Ski jumping flight is modeled in the peer-reviewed literature as a point mass with
lift/drag areas tabulated against angle of attack and posture (Müller et al.; Štrogl; the
FIS wind-compensation modeling work). Generic rigid-body engines (Rapier, Jolt) offer no
useful primitives for posture-dependent aerodynamics, custom landing/fall semantics, or a
determinism story we can rely on, and their collision meshes fight parametric hill
geometry.

## Decision

Implement a custom simulation in `@esj/sim`: point-mass center of gravity plus an attitude
model (torso pitch, ski/V configuration, arm tuck) whose state selects lift/drag areas.
Forces: gravity, aero (from tabulated coefficients vs. angle of attack), friction and
normal-force handling along the inrun, wind via a seeded spatial field. Collisions are
analytic against the parametric hill profile with swept detection and adaptive substeps
(no tunneling even on extreme hills).

## Consequences

- Full control of determinism (fixed timestep, seeded RNG only) — foundation for replays
  and server-authoritative validation.
- We own numerical robustness (guards, fuzz testing) instead of trusting a physics crate.
- No WASM dependency; headless simulation is cheap (server, CI, AI policy iteration).
- Cost: we implement collision, contact and crash response ourselves. Mitigated by the
  2D-profile formulation — ski jumping physics in the literature is planar.

## Alternatives rejected

Rapier (WASM rigid body), hybrid flight+Rapier crash — both lose determinism guarantees,
add binary dependencies and fit the domain poorly.
