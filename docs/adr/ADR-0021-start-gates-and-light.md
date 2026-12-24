# ADR-0021: Start gates, the jury and the traffic light

- Status: accepted
- Date: 2026-12-24

## Context

Every jump started from the same place, so a competition held no decision beyond the jump
itself, and the wind of a round was a lottery the points evened out afterwards. Real events
move the start gate with the conditions, let a coach ask for a lower one, and let nobody go
while the wind is outside a corridor (FIS ICR 415.4, 422.1).

## Decision

- **One optional block in the run's config** (`StartConditions` in `@esj/sim`): whole gates of
  0.5 m below the top one, ticks waited on the bar, and a shift of the mean headwind. It
  travels in the replay header and in the config hash like the abilities do. Without it a run is
  the old one bit for bit, so records, replays and calibration stay valid.
- **Gates only go down.** Every hill is calibrated from its present start; a higher one would
  need a longer inrun and move the origin all coordinates are measured from.
- **Points per metre come from this physics.** A metre of inrun is worth 1.4–3.0 m of
  distance on the real hills, close to linear over twelve gates; the published factors are several
  times higher and would make a lower gate win every time. `cli.ts gates` measures the table in
  `packages/hills/src/start-gates.ts`. The compensation pays 12 % more than the gate costs:
  with an even trade nobody would take the risk of the next rule.
- **A requested gate counts from 95 % of the hill size**, as in ICR 422.1. The jury's gate
  always counts.
- **The jury** (`apps/web/src/game/start-gate.ts`) follows a slow drift of the wind over the start
  numbers and comes down when somebody reaches the hill size. It is a pure function of the event's
  seed and of the rivals' jumps before.
- **The light** runs yellow, green for ten seconds, and red while the wind over the slope is
  outside the corridor. Go pressed too early is remembered and obeyed on green. When the green
  runs out, the jumper goes; an open menu holds it.
- The wind lives on while the jumper waits: `waitOnBar` moves its clock before the first tick.

## Consequences

- Jumps from a lower gate have a record board of their own, because their points contain the
  compensation. Waiting and the wind of the day do not: wind points already answer for them.
- Rooms, sandbox, extreme challenges and hills beyond 300 m have no gates. A replay with a start
  block does not reproduce the hash the server expects, so it cannot be submitted.
- Rivals do not wait for the light; their coaches decide after a simulated trial jump, which costs
  about a third more simulation per round.
