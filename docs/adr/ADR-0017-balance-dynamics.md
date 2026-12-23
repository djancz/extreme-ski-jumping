# ADR-0017 — Balance dynamics and the Sport profile

- Status: accepted (2026-12-23), amended the same day after the first playtest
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

## Amendment, 2026-12-23 — a settled zone (Phase 9)

The first version was hard to hold in a natural way, and the view shook. Measured cause: there was no
position in which the body rested, so the player never stopped tapping, and a casual player
(260 ms, coarse corrections) tumbled in 50–90 % of jumps while a sharp one never did.

1. **Settled zone.** `e` in the feedback term becomes `e·((e/s)² − 1)/((e/s)² + 1)` with
   s = 4°: near the trim the body holds itself, at 4° it is neutral, beyond that the air takes
   over as before. What asks for work is what happens _to_ the jumper: gusts and a bad push.
2. **More damping, less authority** (c 1.2 → 3 /s, A 95 → 75 deg/s²): a tap leans the body
   instead of throwing it. Gusts push harder in return (G 10 → 18) and a mistimed push leaves
   more rotation (110 → 180 deg/s per s): 60 ms settles by itself, 100 ms has to be caught.
3. **The trim follows the steady wind, not the turbulence.** Skis no longer copy every flutter
   of the air; turbulence still changes the angle of attack.
4. **Gust torque grows with v, not v²** (a gust turns the airflow by Δv/v). Invisible at
   26 m/s, a factor of two on the giant hills.
5. **The view never shakes.** Camera tremble (takeoff, landing, crash, instability) and the
   sine flutter of skis and arms are gone; touchdown is one soft dip, trouble is a posture.

The old target "no input falls ≥ 80 % from HS90 up" contradicts a body that holds itself in
calm air. New: ≥ 80 % on flying hills, ≥ 40 % from HS120, none below. In return the gates now
include the casual player (≤ 15 % falls, ≤ 30 % on flying hills).
