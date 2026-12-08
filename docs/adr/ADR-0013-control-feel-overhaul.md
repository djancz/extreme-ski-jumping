# ADR-0013: Control feel overhaul — pointer aims the ribbon, delay-aware follow loop

- Status: accepted
- Date: 2026-12-08
- Supersedes the control-law section of ADR-0012 (modes and ribbon presentation stand)

## Context

With M17 (mouse flight + ribbon) the flight still felt unresponsive, and the rhythm keys
(`Space`/`V`/`L`) are far apart and clumsy. Constraints: keep mouse steering, bring the
keys into a one-hand cluster, and raise sim pitch authority only if client-side fixes turn
out insufficient.

Closed-loop measurement (sim harness with a 60 Hz pilot reacting to α 150 ms late —
human reaction time — now baked into `flight-control.test.ts`) found three causes:

1. **Pilot-induced oscillation.** The M17 proportional law (`error/8`) with reaction
   delay launches full-authority, overshoots ~2×, and rides ~4° _below_ the line the
   pointer holds (mean −4.5°, ±6° swings) — classic PIO. The aero plant is not a pure
   integrator: holding elevated attitude demands sustained authority, so pure P law
   leaves a permanent tracking lag; gain increase only tightens the oscillation.
   Open-loop probe: full stick moves α ~55°/s — the plant is fast; the law was the
   problem.
2. **Altimeter pointer.** M17 mapped screen height to absolute α (12–54° across the
   viewport). A scripted pilot can read α exactly; a human has no internal α gauge —
   the pointer corresponded to nothing visible. The ribbon, the one visible corridor
   reference, was decorative rather than the control datum.
3. **Hand-leaving ergonomics.** In mouse modes only steering moved to the pointer;
   telemark still lived on `L`, forcing the steering hand off the mouse mid-flight.

## Decision

- **Pointer aims relative to the ribbon** (`alphaAimFromPointer`): screen centre means
  "ride the racing line"; vertical offset from centre means offset from it, mapped
  linearly to ±18° (`AIM_HALF_SPAN_DEG`). The player aims the ski at the ribbon they
  see — direct manipulation, no invisible calibration.
- **`FollowLoop`** replaces the stateless proportional law: P on attitude error at a
  delay-safe lead (0.25 s, ~4 rad/s), α-rate prediction 0.15 s ahead (flies the trend,
  not the stale instrument), small rate cancellation (gain 0.25 — the delayed rate
  channel adds phase lag at crossover, so it trims, never steers), pointer-rate feed
  forward at gain 1 (proprioception carries no delay), and a slow integral trim term
  (τ 0.6 s) with **anti-windup** (integrate only inside ±2° — an unclamped integral
  held +10° attitude after a flick and crashed the jump; measured).
- **Telemark primary key `B`** (adjacent to `Space`/`V`; `L`/`Enter` remain aliases).
- **Mouse modes auto-switch side→chase camera** — a few degrees of attitude are
  invisible from the side view; the lag felt worse than it was.
- **Ribbon in-band pulse**: fill opacity breathes 0.1→0.2 while |α − band| ≤ half —
  confirmation readable in the world.
- Drag mode re-tuned (full authority at 550 px/s, faster velocity trust).
- **Tuning method**: parameter sweeps run through the reaction-delayed closed-loop
  harness (72-point grid), metrics = corridor lag, ramp undershoot/overshoot, hold,
  landing outcome — not open-loop vibes. The gate now lives as two repo tests:
  delayed pilot rides the corridor and lands, |lag| ≤ 2.5° mean / 5° max; a realistic
  3°/1 s steering move stays inside the corridor.
- The sim is **unchanged**; the pitch-authority lever (45→55 °/s) turned out unnecessary
  and stays unused. All calibration gates valid by construction.

## Consequences

- Delayed-pilot gate: corridor lag −1.1° mean / 2.6° max (old: −4.5° / 6.3° with
  crashes), 3° steering move tracked inside the corridor, jumps land (telemark
  outcome achievable by the scripted delayed pilot).
- Live browser: aim-pilot lands 85.2 m proto (previous follow: 84.7 m at worse
  tracking), drag 66 m; α within 0.7° of the aim point on Willingen mid-flight.
- `Space`–`V`–`B` is a one-hand rhythm cluster.
  − The law is calibrated against a _modelled_ 150 ms delay; players with slower/faster
  reaction sit off-centre of FOLLOW_PREDICT_S. No user-facing tuning knob (yet).
  − Pointer height now means offset-from-ribbon: scripted pilots from M17 (absolute α
  mirror) must be rewritten (`pointerForAim`).
  − The +5° held excursion still crashes — by design (corridor bite above the band
  top); the gate scenario therefore uses a realistic 3° move.

## Alternatives considered

- **Absolute pointer→α with narrow span** (M17 direction continued) — rejected: the
  calibration is invisible; measured tracking of the delayed pilot stayed ~4° low.
- **Higher pitch authority (45→55 °/s)** — unnecessary; open-loop showed α already moves
  ~55°/s at full stick. Kept as a lever if the flight still feels sluggish.
- **Mouse buttons for rhythm actions** — rejected in favour of steering + a one-hand key
  cluster; may revisit if `B` still feels far mid-flight.
