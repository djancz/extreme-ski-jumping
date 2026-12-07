# ADR-0012: Mouse flight control + in-world corridor ribbon

- Status: accepted
- Date: 2026-12-07

## Context

In playtests of M16 (2026-12-07) riding the rising band did **not** feel like piloting,
and the controls felt clumsy. Two separable causes:

1. **Control bandwidth.** Keyboard pitch is bang-bang (hold ↑ = fixed 45°/s, release),
   which cannot express finesse — every correction overshoots or lags, and the corridor
   demands continuous analog trimming. The measured best flights (proportional law
   `(target−α)/10`) had always flown at 94–180 m in headless studies, but no human
   channel existed to reach that regime.
2. **Presentation.** The corridor was read off a side gauge — instrument-flying, not
   skiing. Steering attention aimed at a UI needle instead of the hill.

Mouse control answers the first cause. Two pointer models are credible, so **both ship
behind a toggle**. The **in-world ribbon + audio** presentation answers the second (gauge
demoted to keyboard/overlay mode).

## Decision

- New pure module `apps/web/src/game/flight-control.ts` maps pointer input to the
  sim's existing continuous `pitch` command (−1..1). The simulation is **unchanged** —
  inputs remain inputs; determinism, replay, and every calibration gate are untouched.
- Modes (persisted, `Fly` selector in the HUD, default keyboard):
  - `keyboard` — unchanged bang-bang keys;
  - `follow` — pointer height maps to a target attitude (12°…54° across the viewport)
    and the jumper tracks it with the proportional law the measured best pilots flew;
  - `drag` — vertical pointer velocity (EMA-smoothed, fast decay) commands pitch rate;
    a still pointer flies neutral.
- The style corridor becomes **visible in the world**: at each takeoff the engine
  rollouts three idealized corridor rides (band−half, band+3, band+half — quiet, fully
  open) through the sim's own aero mirror (`rolloutFlight` in `analysis.ts`, extracted
  from `predictLandingM` so the projection semantics stay byte-identical) and the scene
  draws them as a translucent green ribbon with a bright racing line. Landing/restart/
  hill-switch clear it.
- The α gauge shows in `keyboard` mode or when the debug overlay is on; mouse modes read
  the ribbon (plus M15 audio harshness as the out-of-band alarm).

## Consequences

- Even the software-rendered harness (8 fps, ~250 ms event latency) flies 84.7 m on
  proto-100 with pointer-follow vs the keyboard pilot's 57 m — and lands clean with
  48 style points. On real hardware the follow law is near-lossless.
- Control choice is a settings toggle, not a fork: keyboard gates and E2E stay valid
  (default mode is keyboard; all nine prior tests untouched).
- The ribbon is computed from the sim's own corridor-mirror integration (one formula,
  now shared via `rolloutFlight` between projection and ribbon) — no second physics.
  − `drag` mode lags noticeably at low frame rates (velocity estimate + SwiftShader);
  `follow` is the robust pointer path.
  − Ribbon is computed once per jump from takeoff state — a big mid-flight wind change
  drifts it (documented as guide, like the "est." projection).
  − Three more snapshot/probe surface fields (`flightControl`, `ribbonOn`).

## Alternatives considered

- **Raise keyboard pitch rate** to reduce clumsiness — rejected: bang-bang overshoot
  is structural (the M16 gate work showed 60°/s overshoots the corridor at 250 ms
  delay; faster is worse).
- **Pointer lock / FPS-style stick** — rejected for now: capture semantics fight the
  browser game loop and desktop usage; plain pointer tracking already covers the
  analog bandwidth need.
- **Mouse-only control (drop keyboard pitch)** — rejected: keyboard is the accessibility
  and E2E baseline, and some players prefer keys for the rhythm phases (charge/V/L).
