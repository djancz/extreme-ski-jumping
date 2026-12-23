# ADR-0017 — Balance dynamics and the Sport profile

- Status: accepted (2026-12-23)
- Relates to: ADR-0007 (tuning profiles), ADR-0011 (style corridor), ADR-0013 (control feel),
  ADR-0014 (authoritative multiplayer server)

## Context

Staying in the air took no skill. The player should have to hold their balance or tip over, and
the jump mechanics should sit between `realistic` and `arcade`. The cause was structural. `pitch` set a rotation _rate_, wobble damped itself, and no
state of the simulation meant "the jumper has tipped over". The default control scheme then
held the attitude for the player on top of that.

## Decision

1. **A new default profile, `sport`.** `realistic`, `arcade` and `extreme` stay as they are.
2. **Balance is an optional block of the profile** (`TuningProfile.balance`). Without it the
   older kinematic attitude runs unchanged, bit for bit. `profile-freeze.test.ts` pins 36
   whole-jump fingerprints taken before the change.
3. **The flight position is an unstable equilibrium.** With `e` the deviation from the trimmed
   attitude (degrees, + leaning back):

   `e″ = λ²(q/q₀)·e − c·e′ + A·pitch + G(q/q₀)·gust`

   The trim rotates up from the table into the style band and follows the airflow by itself,
   so the player has one job: keep `e` near zero. `pitch` becomes a weight shift. Moments
   scale with dynamic pressure, so a 15 m/s training hill is naturally gentle and a flying
   hill is not.

4. **Losing it has consequences.** Past the limit (20° over the tips, 17° over the back) the
   jumper tumbles: no control, almost no lift, and always a fall. A mistimed push leaves
   rotation in the body (early: forward, late: back). An unsettled body at touchdown loses the
   telemark, a badly unsettled one goes down.
5. **Gust fronts are a pure function of time and seed**, so `sampleGustAhead` can announce the
   gust that will really arrive. Looking ahead never changes the jump.
6. **Assist does the balancing.** Beginner turns the equilibrium stable, Standard halves the
   work. Assisted jumps stay out of the boards as before (ADR-0007).
7. **Sport is a reference, not a deviation.** It shows no warning labels, ranks on its own
   boards, and counts for the career next to `realistic`.

## Consequences

- Pilots had to learn to balance: the ideal runner and the AI rivals are delayed
  proportional-derivative controllers, the keyboard human a delayed binary one that
  anticipates (`BalancePilot`).
- **Replays must record what was flown.** An unstable system amplifies differences: 1e-6
  between the flown and the stored command grows about 10⁵× over a ski-flying jump. Commands
  are quantized once (`quantizeCommand`) and that value goes to both the recorder and the
  simulation.
- For the same reason flights of half a minute and more cannot be verified by re-simulation on
  another engine. The giant hills stay out of multiplayer.
- Numbers are [~→cal] and guarded by the Sport gates (`sport-gates.ts`, `cli.ts check`): ideal
  pilot never falls and lands HS −8…+3 %, no input falls ≥ 80 % from HS90 up, the human model
  ≤ 10 % (≤ 25 % on flying hills), Beginner without input never, ±100 ms of takeoff error
  costs 5–15 %.
- Gates measure difficulty, not fun. Playtests decide the feel.
