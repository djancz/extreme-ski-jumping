# ADR-0005: Fixed-timestep deterministic simulation, decoupled rendering

- Status: accepted
- Date: 2026-12-07

## Context

Physics must be frame-rate independent (spec §5), replays must reproduce jumps exactly,
and a future server must re-simulate jumps for validation. Browser float transcendental
behavior is not guaranteed bit-identical across engines, so we never promise bit
determinism _between_ machines — only determinism _within_ a run and full recorded state
for playback.

## Decision

- The simulation advances only via fixed ticks (240 Hz command/state tick with ≤ 4 ms
  physics substeps, adaptive within a tick). Wall-clock time never enters sim state.
- All randomness flows through seeded PRNG/noise from `@esj/shared`.
- The browser runs the sim in an accumulator loop fed by real time (Milestone 5: in a Web
  Worker), producing tick snapshots; the renderer interpolates between snapshots and is
  never allowed to influence physics.
- NaN/Inf guards (`assertFinite`) fail loudly in tests.

## Consequences

- Replay recording = input stream + snapshots of the same tick grid → exact playback.
- AI bots and headless tooling consume the identical tick API.
- A very slow frame causes a bounded catch-up (with a documented max catch-up budget),
  never a physics divergence.
