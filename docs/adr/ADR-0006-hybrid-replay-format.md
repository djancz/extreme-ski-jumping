# ADR-0006: Hybrid replay format (input stream + periodic snapshots)

- Status: accepted
- Date: 2026-12-07

## Context

Replay playback must reproduce the original jump including crashes and wind (spec §9).
Independent re-simulation cannot be trusted across browsers/versions (floating-point
transcendentals differ), so pure input-log replays would drift.

## Decision

Versioned hybrid format (`@esj/replay`, format `esj-replay-v1`):

- tick-stamped player/AI command stream (run-length encoded — commands change slowly),
- full compressed state snapshots every N ticks (initially 60),
- header: format version, hill id + config hash, tuning profile, wind seed, ruleset version,
  tick rate, player metadata.

Playback loads snapshots and interpolates between them; seeking is O(1) to the nearest
snapshot. A future compatible-input mode may skip snapshots for size once a stable
deterministic core is proven, but snapshots remain the guaranteed mode.

## Consequences

- Exact, browser-independent playback including falls and conditions.
- Files are larger than pure input logs — acceptable; extreme-mode long jumps get denser
  snapshot cadence computed from duration.
- The same recorder feeds ghost replays (Phase 6) and, with validation tolerances,
  multiplayer replays (Phase 4).
