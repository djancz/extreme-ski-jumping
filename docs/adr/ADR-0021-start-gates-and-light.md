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
  0.5 m below the top one, and ticks waited on the bar. It travels in the replay header and in the
  config hash like the abilities do. Without it a run is the old one bit for bit, so records, replays
  and calibration stay valid.
- **Gates only go down.** Every hill is calibrated from its present start; a higher one would
  need a longer inrun and move the origin all coordinates are measured from.
- **Points per metre come from this physics.** A metre of inrun is worth 1.4–3.0 m of
  distance on the real hills, close to linear over twelve gates; the published factors are several
  times higher and would make a lower gate win every time. `cli.ts gates` measures the table in
  `packages/hills/src/start-gates.ts`. A gate of the jury pays exactly what it costs.
- **A requested gate pays 1.4 times that, from 90 % of the hill size.** ICR 422.1 asks for 95 %. With
  95 % and an even trade a request lost 2–10 points on average on every hill measured, because good
  jumps average 93 % of the hill size here. With the chosen numbers two gates gain an elite jumper
  about half a point to a point, five gates cost more than they bring unless the jump is long.
- **The jury** (`apps/web/src/game/start-gate.ts`) opens with the gate three forejumpers call for,
  comes down when somebody reaches the hill size or the field gets long, and goes back up after a run
  of short jumps. It is a pure function of the event's seed and the rivals' jumps.
- **The mean wind has no say.** A drift of the headwind over the start numbers was built and taken out
  again: 1 m/s of it moves a Sport jump by −0.0 to 1.2 m on large hills and by −2 to −6 m on flying hills,
  while the published wind factors, in use at the time (see ADR-0024), took 6–12 m worth of points
  for it. It would have been a lottery.
- **The light** runs yellow, green for ten seconds, and red while the wind over the slope is
  outside a corridor around the prevailing wind of that run; after half a minute the jury lets go
  in any case. Go pressed too early is remembered and obeyed on green. When the green
  runs out, the jumper goes; an open menu holds it.
- The wind lives on while the jumper waits: `waitOnBar` moves its clock before the first tick.

## Consequences

- Jumps from a lower gate have a record board of their own, because their points contain the
  compensation. Waiting does not count as anything special.
- Rooms, sandbox, extreme challenges and hills beyond 300 m have no gates. A replay with a start
  block does not reproduce the hash the server expects, so it cannot be submitted.
- Rivals do not wait for the light; their coaches decide after a simulated trial jump, which costs
  about a third more simulation per round.
