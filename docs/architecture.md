# ESJ System Architecture

Version 0.1 · Companion to ADR-0001…ADR-0009 · Status: living document

## 1. Goals & constraints

- The core simulation runs headless, identically, in: browser (worker), Vitest, Node CLI,
  and (Phase 4) the authoritative server.
- Rendering, UI, audio, cameras never influence physics.
- Hills are data; new hills/new modes must not fork simulation code.
- Replays must reproduce jumps exactly on any machine (recorded state, ADR-0006).
- 60 FPS target on integrated GPUs; physics tick cost must stay negligible.

## 2. Workspace layout & dependency rules

```
                 ┌─────────────┐
   apps/web ───▶ │ @esj/scoring│ ◀─── apps/server (Phase 4)
      │          └─────────────┘
      │          ┌─────────────┐
      ├────────▶ │ @esj/replay │
      │          └──────┬──────┘
      │          ┌──────▼──────┐
      ├────────▶ │  @esj/sim   │   ← pure, deterministic, zero-render
      │          └──────┬──────┘
      │          ┌──────▼──────┐
      ├────────▶ │  @esj/hills │
apps/server      └──────┬──────┘
      │           ┌─────▼──────┐
      └─────────▶ │ @esj/shared│
                  └────────────┘
```

Allowed imports (enforced by review + future lint rule):
`shared` ← `hills` ← `sim` ← `replay`/`scoring` ← `resim`/`headless` ← `web`/`server`.
`athletes` (jumpers as data) sits beside `hills` and imports only `shared`.
`sim` and below: no DOM, no Node APIs, no `Math.random`/`Date.now`/`performance.now`.

## 3. World model

Physics runs in the **vertical plane** (x = downhill horizontal, y = up) — matching the
planar formulation of the research literature and keeping collisions robust. The renderer
lifts the 2-D profile into a full 3-D hill (extrusion + terrain decor). Crosswind and
lateral effects are aesthetic/scoring-relevant until a documented 3-D extension (Phase 6
consideration).

Units: SI (m, kg, s, N, Pa). Degrees only at config boundaries.

## 4. Simulation core (`@esj/sim`)

### 4.1 Tick model

- Tick rate: 240 Hz for command/state boundaries; integrator substeps inside a tick with
  dt ≤ 4 ms (adaptive when airspeed × dt would exceed a safety fraction of local feature
  size — protects extreme hills).
- `SimConfig`: hill, tuning profile (ADR-0007), wind seed + parameters, athlete mass,
  assists config, ruleset id.
- API (shape, not final):

```ts
interface Sim {
  pushCommand(tick: number, cmd: PlayerCommand): void;
  step(ticks: number): void; // advance exactly N fixed ticks
  getState(): SimState; // snapshot (plain data, structured-cloneable)
  drainEvents(): SimEvent[]; // takeoff/landing/crash/finish events
}
```

- `PlayerCommand` (tick-stamped axes): `crouch`, `takeoffCharge` (0..1 released flag),
  `pitchTarget` (-1..1), `vOpen` (0..1), `telemark`.
- `SimEvent`: `TakeoffEvent{timingError, impulse}`, `LandingEvent{distance, impact,
telemarkQuality, outcome}`, `CrashEvent`, `FinishEvent{distance, ...}` — events drive
  scoring, UI, audio and replays.

### 4.2 Jumper model

Point-mass CoG + attitude state: torso pitch, ski opening (V-angle), arm tuck, telemark
flag, plus a stability oscillator (wobble amplitude/frequency — simplified short/long
oscillation mode from research). Attitude + airflow direction → angle of attack α →
lift area LA(α, vOpen, wobble) and drag area DA(α, vOpen, wobble) from tuning tables.

Forces: `F = m·g + ½ρ·v_air²·(−DA·v̂ + LA·n̂)` with v_air = v − wind(pos, t). Seeded
gust field perturbs both; wobble dynamics convert bad α into growing instability unless
the player damps it (assist scaling).

### 4.3 Phases

| Phase   | Model                                                                                       |
| ------- | ------------------------------------------------------------------------------------------- |
| Inrun   | constrained slide along profile: gravity tangential, friction μ(v, wax, crouch), small aero |
| Takeoff | impulse window around table edge; timing error scales impulse + injects wobble              |
| Flight  | full aero as above                                                                          |
| Landing | swept contact vs profile; outcome from slope-relative speed, α mismatch, telemark stance    |
| Outrun  | on-surface deceleration (drag + brake friction); crash = high-drag tumble state             |

Distance = arc length along landing profile from table edge to first contact (real rule).

### 4.4 Numerical safety

`assertFinite` at transitions; per-tick speed/height clamps only in sandbox profiles
(never realistic); fuzz harness (Milestone 3) runs thousands of randomized-but-seeded
jumps across all catalog hills asserting finite state, no tunneling, sane distance bounds.

## 5. Hills (`@esj/hills`)

`HillDefinition` (data; provenance-flagged): meta (name, country, HS, K, category),
inrun (angle, length, transition radius, table angle/length), landing (parabola derived
from K-point + landing angle rules), outrun, hillside styling, environment (altitude,
temperature, default wind regime). `buildHill(def)` samples the cross-section into a
dense polyline (arc-length parameterized) exposing:

```ts
surfaceAt(x): {y, slope, normal, curvature}
arcLengthBetween(a, b): number        // distance measurement
profileRange: {startX, endX}
```

Analytic segment formulas (line/arc/parabola) + polyline queries for robustness. All
hills — HS20 to HS5000 — go through the same code (spec §6).

## 6. Environment & wind

Deterministic field: base head/tail component + crosswind + gusts, as seeded fractal noise
over position along hill and time. Gate measurement mirrors real competitions: measured a
few seconds before arrival at a reference point, displayed to player; competitive modes
re-roll per-competition seeds; fairness analysis available to tools (research: "Wind and
fairness in ski jumping" modeling papers).

## 7. Client (`apps/web`)

```
input ──▶ command buffer ──▶ sim (240 Hz accumulator; Phase 2: Web Worker)
                                │  snapshots + events
                                ▼
              interpolation buffer ──▶ scene layer (Three.js) ──▶ canvas
                                │
                                └──▶ HUD/React UI (tick-synced store)
```

- **Scene layer** owns all Three.js; consumes interpolated snapshots; builds hill meshes
  from hill geometry; procedural jumper rig poses from attitude state; particle snow,
  fog, shadow light rig with quality tiers (low/medium/high).
- **People** (`people.ts`) are instanced figures in three levels of detail. Clothes come from palettes
  read per instance and all movement runs in the vertex shader, driven by one clock and one cheer
  level, so a full stand costs a few draw calls and nothing on the main thread.
- **The jumper** is built per bone from a `JumperLook` (`@esj/athletes`), its shadow is the same parts
  flattened onto the slope along the sunlight (`ground-shadow.ts`).
- **Two passes per frame** on real hills: the far land with its own camera, then the venue
  (`backdrop.ts`, ADR-0019).
- **Floodlights** (`floodlights.ts`) are real spotlights that join the scene only in evening weather,
  two of them on the low tier and four above it. Changing their number compiles the lit materials
  anew, so they are switched with the weather and never during a jump.
- **Snow, sky and woods** are computed in shaders from world position and weather, without textures.
- **Cameras** are pure functions over interpolated state + rig config; transitions use
  critically damped smoothing (`approach` from shared).
- **Render loop** never calls into sim except `pushCommand` + `step` accumulator with a
  catch-up budget (freeze-and-drop, not spiral).
- Milestone 5 note: worker migration keeps this contract — worker posts snapshot/event
  batches; commands post inbound.

Events and input (`apps/web/src/game/`):

- `tournament.ts` runs any event described by a `TournamentFormat`; `season.ts` strings twenty of them
  into a World Cup season and holds nothing but results, from which every standing is computed.
- `broadcast.ts` picks the rivals that get airtime, flies them again from the seeds of the event into a
  recording, and moves a cursor over it. The engine keeps the set of jumps nobody has seen yet, and the
  board is drawn without them.
- `gamepad.ts` turns the browser's controller state into the actions of `bindings.ts`; `ui/pad-menu.ts`
  moves the focus over whatever controls are on screen.

## 8. Replays (`@esj/replay`)

See ADR-0006. Recorder wraps sim I/O; playback reads snapshots and feeds the same
interpolation/scene layer. Format carries formatVersion + migration registry.

## 9. Multiplayer outlook (Phase 4 design anchors, built early)

- Turn-based competitions: each jumper's attempt = command stream + config hash → server
  re-simulates headlessly → authoritative distance/score (client result is advisory).
- Tolerances for float divergence: server accepts re-sim within ±(0.05 m + ε); larger
  discrepancies → server result wins; results reference simVersion+rulesetVersion.
- Latency-hiding: the jump itself is local (responsiveness); only results and lobby state
  traverse the network. Spectators subscribe to snapshot streams.
- Ghost replay = replay stream of another player rendered in your scene, physics-free.

## 10. Persistence

- v1: localStorage profile (records, settings), versioned JSON schemas.
- Phase 3: IndexedDB for replays (binary-ish records), import/export files.
- All persisted blobs carry `schemaVersion`; migration functions tested.

## 11. Testing strategy (spec §16)

| Layer             | Tool              | Examples                                                                                                  |
| ----------------- | ----------------- | --------------------------------------------------------------------------------------------------------- |
| Unit              | Vitest            | aero tables monotonicity, geometry queries, scoring math                                                  |
| Simulation-level  | Vitest + headless | inrun speed band, takeoff timing sensitivity, landing detection, no-tunnel at 100+ m/s, replay round-trip |
| Stability fuzz    | headless CLI      | 10k seeded jumps across catalog: finite, bounded, no tunneling                                            |
| Calibration gates | headless CLI      | targets from docs/physics.md fail the build on regression                                                 |
| E2E               | Playwright        | page loads, jump completes, HUD shows distance                                                            |
| Perf              | tinybench         | sim tick cost, 1k-jump budget                                                                             |

## 12. Performance budgets (working targets)

- Sim: 1000 HS130 jumps headless < 60 s; tick < 10 µs average.
- Render: < 13 ms frame on mid integrated GPU at medium tier; draw calls < ~300.
- Load: hill + scene < 3 s on local dev; the terrain of a real hill adds 38 kB on its first visit.
- Workload pinned by `e2e/perf.spec.ts`: `low` ≤ 60 calls and 110 k triangles, `medium` ≤ 125 calls
  and 620 k, `high` ≤ 135 calls and 1.3 M, each including the one-off shadow redraw.

## 13. Error handling

Sim throws on non-finite state (fail loud). Client wraps sim ticks: on throw → auto-dump
snapshot + config → repro file (`replays/`), show friendly crash overlay with export
button. UI errors never silently swallow.
