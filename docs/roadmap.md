# ESJ Development Roadmap

Version 0.1 · Status legend: `[x]` done · `[~]` in progress · `[ ]` planned

> Each milestone ends with a working, tested application and a commit. No milestone is
> complete until `pnpm verify` passes and the acceptance criteria below are demonstrated
> (simulation gates via headless runs; gameplay by playing in the browser).

## Phase 0 — Research & architecture — `[x]`

- [x] Repo, git init, toolchain (pnpm workspaces, TS strict, ESLint, Prettier, Vitest)
- [x] Documentation: README, AGENTS, GDD, architecture, physics model, hill catalog
- [x] ADRs 0001–0009 for all fundamental decisions
- [x] Placeholder 3D scene served via `pnpm dev`
- [x] Research pass: lift/drag-area tables + calibration data retrieval (Funato & Sakurai
      2026 review — anchors re-grounded, see docs/physics.md §7–8)

## Phase 1 — Playable physics prototype — `[x]` exit gate FAILED 2026-12-07 → repaired & re-gate PASSED via Phase 1R

### Milestone 1 — Foundations `[x]`

Acceptance: repo green under `pnpm verify`; docs committed; dev server serves scene.

### Milestone 2 — Hill system `[x]`

Parametric hill definitions + builder (inrun/table/landing/outrun), geometry query API,
4 catalog hills (HS20, HS100-proto, HS240-style, HS5000 synthetic).
Acceptance: unit tests — K-point/HS distances hit definition values within 0.5 m; normals
/curvature sane; extreme hill builds and queries without degenerate segments.

### Milestone 3 — Physics core (headless) `[x]`

Integrator, inrun friction, takeoff window, aero tables, wobble/stability, wind field,
swept landing detection, crash/outrun, events. Headless CLI: `jump` (telemetry CSV),
`sweep`, `check` (calibration gates), `fuzz`.
Done 2026-12-07: all gates pass — §7 anchors green (`cli.ts check`), fuzz 10,000 jumps
clean (41 % crash rate at chaotic policy inputs), timing sensitivity 15 %, 1,000 jumps
7.7 s. Aero tables fitted to Funato & Sakurai 2026 force anchors (corrects v0.1 L/D and
flight-time assumptions — see docs/physics.md §7).
Acceptance (hard gates):

- Calibration anchors of docs/physics.md §7 within stated bands (`realistic`).
- Fuzz: ≥ 10,000 seeded jumps across the 4 hills — no non-finite state, no tunneling
  (landing within 0.5 m of true crossing), distances within sane bounds.
- Takeoff timing sensitivity: ±100 ms changes distance ≥ 2% (skill lever exists).
- Perf: 1,000 HS130-class jumps < 60 s.
- Unit tests: aero monotonicity, landing outcome matrix, event ordering.

### Milestone 4 — Tuning & parameter tooling `[x]`

`realistic/arcade/extreme` profiles as data; CLI `sweep` over tuning + `profiles`
command; versioned telemetry overlay contract (`@esj/headless` `TelemetryStream`,
contract v1). Done 2026-12-07: arcade ≥ 10 % longer at equal inputs (test), every
profile/hill/config deviation surfaces via `tuningLabels` ("not record-legal" for
explicit switches — ADR-0007 honesty).

### Milestone 5 — Playable prototype in browser `[x]`

Three.js hill mesh from hill geometry, procedural jumper, sky/snow/lighting pass,
keyboard controls (inrun/takeoff/pitch/V/telemark/restart/camera), fixed-timestep loop
with interpolation, 3 cameras (side/chase/cockpit), HUD (speed/distance/wind), debug
vector overlay, instant restart < 1 s.
Acceptance: Playwright E2E completes a jump and reads a distance from the HUD; manual
playtest session with tuning notes; ≥ 50 FPS on integrated-GPU profile at medium tier.

Done 2026-12-07: full loop playable; 3 Playwright E2E tests green twice consecutively (HUD
distance read-out, restart < 1 s, keyboard wiring, telemetry contract v1 overlay). FPS
sub-gate **closed 2026-12-07**: ≥ 50 FPS at medium tier on real hardware.

**Phase 1 exit gate: a playtest finds the jump loop fun enough to continue.** Attempted
2026-12-07: **FAILED**. Landing outcome unreadable, telemark press feels dead, no
input→distance link, flights read as "dying" short of K; target feel: _realistic
ski-jumping broadcast_. Phase 2 blocked pending a fun-repair spike. → Re-gate same day
after Phase 1R below: **PASSED** (causal feedback must stay central). Phase 2 unblocked.

## Phase 1R — Fun repair `[x]` (2026-12-07, re-gate PASSED)

Scope: causal-feedback spine + broadcast landing read, built on the root-cause defect pack
(telemark reachability, positional jump-out) and the hill re-author that lets an ideal
jump land near HS. Implemented:

- **Live landing projection** (`apps/web/src/game/analysis.ts`): every frame integrates
  the sim's own aero model forward from the current state — projected landing distance
  - meters vs K during flight ("≈ 94 m · +4 vs K"). Error against the actual landing
    measured ≤ 3.8 m early flight, ≤ 0.6 m late flight (unit-tested). This is the
    broadcast "virtual KG line" analog.
- **Telemark lock-in stamp**: the press visibly registers ("✓ TELEMARK LOCKED") the
  moment the stance enters the scoring window — the input→outcome link that felt dead.
- **Broadcast landing read**: outcome-colored distance card (telemark green, jump-out
  amber, fall red) + K/HS sentence ("over K by 5.9 m").
- **Post-jump meter attribution** ("Where did the meters go?"): three deterministic
  counterfactual headless runs on the _same hill, profile and wind seed_ decompose the
  gap to a perfect-pilot reference into takeoff timing / flight & landing / wind, with
  exact closure (timing+control = ref−own, unit-tested). Real-broadcast analog: coaches
  and FIS wind-compensation points explain results in meters, not vibes.
- `@esj/headless`: `RunOptions.windOverride` passthrough for calm-air counterfactuals.

Gates: `pnpm verify` 61 tests green; calibration anchors unchanged (96.4/239.4); E2E 3/3
extended to assert projection + attribution card in the live browser. Exit: re-playtest —
the loop must now read as broadcast-shaped fun.
**Result 2026-12-07: PASSED.**

## Phase 2 — Core single-player game `[x]`

≥ 10 real hills (research pass w/ provenance) + fictional set; visual identity pass
(materials, trees, stadium, crowd, quality tiers); refined animation & control schemes
(playtest-driven); 5+ cameras; Quick Jump + Training modes; `ruleset-fis-v1` research +
implementation; AI bots (sim-driven policies, difficulty axes); stats & records with
assist/profile tagging. Exit: full 2-round competition vs 5 bots playable end-to-end;
E2E coverage of critical journeys.

**Done first (M7, 2026-12-07):** ✅ `ruleset-fis-v1` — research + implementation +
in-game integration. Anchors, judge model and wind factors documented in
`docs/scoring.md`; the HUD reads competition points broadcast-style (total, DIST ·
STYLE · WIND, five judge marks with the dropped high/low struck through). Judging is
seeded-deterministic (replayable); score + attribution card coexist post-jump.

**M8 (2026-12-07):** ✅ hill records — localStorage-backed personal bests keyed
hill+profile, "★ NEW HILL RECORD" flash, strictly-greater rule (same-seed replays
are not re-records).

**M9 (2026-12-07):** ✅ bot meet v1 — 5-Bot Meet mode: five fictional competitors
(NOR/FIN/CZE/AUT/FRA) jump the same hill+profile via the deterministic headless
runner on the measured keyboard-human skill ladder (σ 0.4–2.6 m), each facing their
own seeded wind with ruleset compensation doing its job. Live standing during
flight, player rank (`P4/6`) on landing.
**M10 (2026-12-07):** ✅ 2-round competition — rivals jump both rounds (their
results freeze per round), totals decide, HUD reads `r1 + r2 = total` with a
FINAL board; R advances rounds / restarts rounds / opens a new competition.
**Phase-2 exit condition "2-round competition vs 5 bots playable end-to-end":
met** — E2E test 3 covers the whole arc in the live browser (R→round 2→FINAL→R→
fresh).
**M11 (2026-12-07):** ✅ real-hill research pass — ten verified World Cup hills
implemented (Innsbruck, Lahti, Oslo, Oberstdorf, Sapporo, Zakopane, Garmisch,
Bischofshofen, Willingen, Kulm, Planica joins existing Vikersund = **11 real hills**):
HS/K verified per-hill against FIS 2025-26 calendar references + national-wiki hill
infoboxes (found and fixed four wrong v0.1 values: Willingen K130 not K145, Zakopane
K125, Sapporo Ōkurayama HS137/K123, Lahti K116); geometry from the documented design
rules [~], each hill headless-validated (exit-speed band + σ1.2-human median within
±3 % of K, zero jump-outs/crashes); venue wind regimes seeded [~]. Catalog doc rebuilt
(docs/hills/hill-catalog.md v0.2).
**M12 (2026-12-07):** ✅ broadcast cameras — six rigs (side pan, chase, cockpit, TV
broadcast long-lens crane, fan POV below the hill, static overview), rig math extracted to
a pure, unit-tested module (`apps/web/src/scene/camera.ts`), hill-size-scaled so flying
hills stay framed; keys 1–6 + C, HUD names the live rig; overview doubles as the opening
establishing shot; mid-flight screenshots checked for every broadcast rig.
**M13 (2026-12-07):** ✅ Training mode — four drills (Takeoff on K, Telemark
landing, Quiet flight, All-in-one) as pure measured judgements of the jump's own
observables (drills.ts + tests): verdict in physical units, pass streak, live
target read against the projection, and an orange ghost band drawn across the
landing hill at the drill target. Training deliberately measures, never ranks:
no records, no FIS points, no rivals — while the causal-feedback spine
(projection + attribution card) stays on, because that is the training tool.
**M14 (2026-12-07):** ✅ Playable-feel pack (root cause measured: 90 %-quality takeoff
window ±25 ms, early-release cliff to 0.3 m, and every post-edge release silently
collapsing to the passive hop). Realism call (ADR-0010): realistic τ 0.085→0.15 s with
impulse floor 0.4 (per physics.md's own model), arcade τ 0.20; late presses graded
symmetrically through an on-surface hold-off window (≤0.2 s / ≤0.15 m drop, sim.ts
crossTable/resolveTakeoff); bot timingSigma ×1.7 to keep the measured σ ladder.
Readability: pulsing takeoff gate at the ideal release point (scene.setTakeoffGate),
instant takeoff flash with ms+quality, track-edge rails + distance ticks for speed/scale,
landing card ranked by biggest factor. Gates: anchors untouched (96.4 m proto, 239.4
Vikersund), ±100 ms sensitivity ≈11 % symmetric, σ1.2 keyboard-human medians land K±1.3 %,
per-bot σ ladder re-verified, 95 unit tests, E2E 9/9.
**M15 (2026-12-07):** ✅ Atmosphere + juice pack (with readable timing, what is left is a
flight that just hangs, a silent hill and an inrun that is dead time). Procedural WebAudio
layer (audio.ts, pure parameter maps + tested): ski rumble and wind bed follow speed,
wobble harshness and closing hill; crowd swell near landing; a rising gate cue with a
click at the release point gives the timing game a rhythm affordance; takeoff/landing
thumps and cheer scale with quality/impact. M mutes (persisted). Camera juice:
speed-proportional FOV stretch on chase/cockpit + decaying takeoff/landing shake sized to
hill scale. Fast restart: joinInrun steps the deterministic sim to ~3.5 s before the gate
(first 2.2 s cut turned every uncharged test pilot into a 35 %-impulse hop — charge time
0.9 s + reaction sets the floor; 102 unit tests, E2E 9/9).
**M16 (2026-12-07):** ✅ Flight piloting — style corridor (active flight piloting;
measurement: flight was mechanically "hang at the stall edge" — set-α-then-hands-off beat
an active bang-bang pilot 99.4 vs 95.3 m and distance-vs-α rose monotonically to stall).
ADR-0011: the comfort band **rises** with along-hill progress (26° at the table edge → 36°
at HS [~], mirroring real style rotation) and the corridor bites — out-of-band flight
loses lift/gains drag (per 10° error), in-band is neutral and self-damping, so the optimum
is strictly inside a moving target. Pitch rate became `stability.pitchRateDegS` (realistic
45°/s: at 60°/s keyboard bang-bang overshot the corridor at 250 ms delay and broke the
human gates; arcade keeps 60°/s + a static forgiving band with no bite). Recalibration:
corridor ride removed the old wobble tax (+5 m on anchors) → dragScale 1.0→1.1 [cal→M16];
gates green: 95.0 m proto / 227.4 m Vikersund telemark (f 3.77/7.97 s), ±100 ms ≈10 %
symmetric, σ1.2 keyboard-human ≤2.3 % of K on four hills, bot ladder unchanged (in-band
flight neutralizes α noise — bots needed no retune). Presentation: HUD α gauge (needle,
rising band, stall-edge marker, wobble column, `hud-alpha`), live band-rise assertion in
E2E, and `predictLandingM` mirrors the corridor formula exactly. E2E pilot now tracks the
corridor too, and `waitForRun` restarts a caught-too-late run so the scripted pilot always
charges fully (9/9 E2E green, 106 unit tests).
**M17 (2026-12-07):** ✅ Mouse flight control + in-world corridor ribbon (corridor tracking
did not feel like piloting — keyboard bang-bang can't express analog trimming, and the
side gauge made it instrument-flying). ADR-0012: pure `flight-control.ts` maps pointer →
the sim's continuous pitch command — `follow` (pointer height = target attitude,
proportional law), `drag` (pointer velocity = pitch rate, EMA + fast decay), keyboard
unchanged and default (Fly selector, persisted). The corridor is now drawn **in the
world**: `rolloutFlight` (extracted from `predictLandingM`, semantics byte-identical)
flies three idealized corridor rides from the real takeoff state; the scene renders a
translucent ribbon with a bright racing line, cleared at landing/restart/hill-switch. The
α gauge steps back to keyboard/overlay mode; M15 audio stays the out-of-band alarm. Sim
untouched → all calibration gates valid unchanged. Measured: pointer-follow lands 84.7 m
proto (even at 8 fps SwiftShader; keyboard pilot 57 m), drag 65 m; E2E 10/10 incl.
ribbon-visible + gauge-gated assertions, 113 unit tests.
**M18 (2026-12-08):** ✅ Control-feel overhaul (the flight felt unresponsive and the rhythm
keys sat far apart). ADR-0013 diagnosed the real causes with a reaction-delayed
closed-loop harness (60 Hz pilot, α seen 150 ms late): the proportional law overshot 2×
and rode 4.5° under its own aim (pilot-induced oscillation); the pointer was an altimeter
with invisible calibration; telemark lived on `L`, far from the mouse. Fixes, sim
untouched: pointer now **aims relative to the ribbon** (screen centre = racing line, ±18°
span); `FollowLoop` = delay-safe lead 0.25 s + 0.15 s α prediction + rate trim +
pointer-rate FF + slow anti-windup integral (tuned on a 72-point sweep through the delayed
harness); the harness is baked into the unit suite as a PIO gate (delayed pilot rides the
corridor, lands, |lag| ≤ 2.5° mean — old law failed with crashes); telemark primary key
`B` (one-hand `Space`/`V`/`B` cluster, `L`/`Enter` alias); mouse modes auto-switch to
chase camera; ribbon breathes while in-band; drag re-tuned. The pitch-authority lever
(45→55 °/s) measured unnecessary (α already moves ~55°/s at full stick) — stays unused.
Live: aim-pilot lands 85.2 m proto; delayed-pilot corridor lag −1.1°/2.6° max (old
−4.5°/6.3°). E2E 10/10, 117 unit tests. Visual identity now the next Phase 2 item.
**M19 (2026-12-08):** ✅ Visual identity pass — the silent white valley became a dressed
World Cup venue, all instanced (a few draw calls) and seeded per hill id (deterministic
presentation, shared RNG): pure placement module (`scene/environment.ts`, 10 unit tests) +
`environment-mesh.ts` renders forest (conifers with trunk+crown instances, count scaled by
hill span and tier), grandstands with palette-colored crowds on sloped decks, floodlight
towers and cycling trackside banners along the landing hill (a speed cue exactly where the
slope read as empty). Layout keeps every camera lane provably clear: main stands sit past
the profile end, tree/stadium clearance is unit-tested, and the fan-POV rig's floor was
raised to skim above the crowd deck. The renderer gained a gradient sky dome, ACES filmic
tone mapping and per-hill snow drift banding; quality tiers re-dress the world (low 386 →
high 1928 trees on Willingen). The pass also caught a real geometry bug: the hill ribbon
pushed a twisted interior quad per section (left-skirt-bottom → right-skirt-top) — the
diamond "quilt" visible on the snow since M5 — plus self-shadow acne on the shallow slope;
both removed (live browser verified on Willingen/proto). Sim untouched → all calibration
gates valid unchanged. 127 unit tests, E2E extended with live dressing assertions.
**M20 (2026-12-08):** ✅ Difficulty axes UI — the two adjustment surfaces ADR-0007 always
promised became real choices. **Field strength** (`difficulty.ts`, pure + 6 tests): club /
continental Cup / world-cup / legend scale the bot σ ladder (timing/α multipliers,
superhuman floors, telemark-skip cap); `world-cup` is the identity, so the default build
is bit-identical to the calibrated one. The rivals ARE the axis — switching regenerates
the live field instead of mixing rounds decided against different opponents. **Assists**:
the sim's own `AssistLevel` (milder gusts + extra damping, never hidden physics) is now
wired into the live sim from the HUD, default `off` → gates valid by construction.
ADR-0007 honesty: records are assist-tagged — assisted jumps stay as tagged history but
never compete on the PB board (legacy untagged entries count clean). Ladder verified
through the production path end-to-end: mean field points rise strictly club → legend at
identical seeds (headless over 60 draws; live E2E over three drawn rounds, worst margin
+13.4 pts across every 3-round window). Caught an M18 leftover: the telemark cue still
said "press L". 135 unit tests, E2E 11 tests incl. live axis assertions.
Remaining Phase 2 scope: per-hill wind-factor sheets from FIS jury PDFs
(interpolations currently [~]).
**M21 (2026-12-08):** ✅ Record book — stats & records screen (`P` opens a centered ledger
over the live scene; `stats.ts` pure + 6 tests). Honest by construction (ADR-0007):
headline stats (longest/best) rank realistic+clean jumps only; medals sit per hill AND per
physics profile with visible tags; assisted jumps stay as tagged history ("kept as history
— medals are clean only"), never medalling and never touching the PB board. Summary counts
jumps/telemarks/jump-outs/falls/metres flown/hills visited; a recent-jumps ledger names
hill, distance, points, outcome and deviation tags. The live playtest caught an ADR-0007
slip in the first cut — an arcade jump had become "longest clean" — headline stats are now
realistic-only, matching the rules the medal boards already followed. 141 unit tests; E2E
flies a real jump and asserts the book through the keyboard path.
**M22 (2026-12-09):** ✅ Per-hill wind-factor data pass — closes Phase 2. All 12 real
catalog hills now carry their **published** FIS jury-sheet head-wind factor (`HillScoring`
data + `provenance.scoring: verified` on the hill configs; `@esj/scoring` prefers
published factors and keeps the [~] interpolation ladder only as the fictional-hill
fallback; a catalog gate test forbids a real hill without one). Values verified against
official Swiss-Timing Hill Data blocks (2024–2026): flying hills Vikersund/Planica/Kulm
**14.40/21.60** — the old K > 130 cap of 11.70 had been under-compensating real ski flying
badly; Willingen 11.70; Bischofshofen/Zakopane/Sapporo/Oberstdorf(DE) 10.80; Garmisch
10.44; Oslo/Innsbruck/Lahti 9.90. The pass caught a wrong [V] attribution: the ladder
claimed K120→11.70, but current K120 sheets publish 9.90 — real Oslo/Innsbruck jumps had
been over-compensated ~18 %. Tailwind = 1.5× head is now confirmed straight off the sheets
(historical 17.42 tails in 2015/2020 sheets are why factors ride with their sheet dates).
Sapporo K 123 upgraded to verified from 2025+2026 sheets. Live probes through the
production scoring path: proto-100 8.0 (fallback), Oslo 9.9, Vikersund 14.4. 145 unit
tests. **Phase 2 done.**

**M23 (2026-12-09):** ✅ `@esj/replay` v1 codec implemented (ADR-0006). Format
`esj-replay-v1` = versioned header + tick-stamped RLE command stream + full
`SimState` snapshots every 60 ticks + the sim event log; playback reads snapshots
and interpolates (never re-simulates), so seeking is O(log n) to the nearest
snapshot and cross-engine float jitter cannot drift a replay. `ReplayRecorder`
records through canonical projections only — it owns its stored copy, so the
engine's reused command object cannot alias into the file. Everything a replay
reproduces (snapshots, commands, interpolated values) quantizes to 1e-6: playback
is file-content-stable rather than transcendental-stable, which is what the
Chrome/Firefox byte-stability exit actually needs. `encodeReplay` writes a fixed
key order and `decodeReplay` re-projects key-by-key and validates strictly
(unsupported format, non-finite state, out-of-order or truncated snapshots,
non-increasing runs all throw) — a hostile or foreign-versioned file is rejected,
never silently reshaped. Recorded through `stateAtTick`/`commandAtTick`: exact at
snapshots, interpolated inside same-phase gaps, holding the earlier state across
a phase boundary instead of mixing phases, and holding (not extrapolating) when a
recording starts mid-jump. Engine wiring: one recorder per jump (join-inrun
approach included), commands captured on the `pushCommand` path, states and events
per tick, `finish` event closes the file with distance/outcome; `telemarkQuality`
is derived from the landing event, not stored raw on the header. Dev/E2E handle
`__esj.exportReplay()` / `__esj.replayProbe()`. Played in-browser: 48.3 m landed
and 53.1 m fall on proto-100 — encode → decode → re-encode byte-identical both in
Chromium and Node-side against the same bytes, tail snapshot on `totalTicks`,
uniform 60-tick cadence, distance matches the live probe exactly
(`esj-replay-v1`, 32 KB / 5.6 k ticks uncompressed). Honest size note: RLE collapses
repeating inputs but not same-phase ramps, so a continuously-steered jump costs
~1 run per command-bearing tick; gzip beats restructuring if size ever matters.
153 unit tests, E2E 12/12.

## Phase 3 — Replays, weather, audio, Extreme & Sandbox `[x]` (2026-12-09 — weather, both modes and the audio audit playtested on real hardware)

`@esj/replay` v1 codec + Replay Theater UI (timeline, slow-mo, frame-step, cameras,
trajectory viz, save/load files); weather & time-of-day systems (snow, fog, lighting);
procedural audio (wind/carving/impact/crowd); Extreme Mode + Sandbox Mode UIs with
record quarantine. Exit: replay byte-stable playback across Chrome/Firefox in CI; audio
present; both modes playable.

**M24 (2026-12-09):** ✅ Replay Theater UI — Phase 3 replay scope done. T opens a theater
over the last jump (button after landing, too); the pure `ReplayTheater` cursor
(apps/web/src/game/theater.ts) advances a decoded file at 240 Hz × speed while the live
sim is untouched — recorded states render through the same scene.update path, so all six
cameras and the debug vectors work on replays. Timeline: scrub slider +
Takeoff/Wobble/Landing/Run-out event marks; playback at ¼×/½×/1×/2× slow-mo ladder;
frame-step ←/→ (Shift ×10) pauses; trajectory polyline (violet, scene-level, independent
of the O overlay) draws itself along the cursor. Save writes canonical `esj-replay-v1`
JSON as `esj-<hill>-<dist>.esjreplay`; open runs the same decodeReplay validation as CI —
a hostile file shows the honest `replay: invalid file — …` line in the panel instead of
crashing or reshaping. Opening a foreign hill switches to it first so geometry always
matches the recording; R/Escape/T take the scene back to the live jump. Played in-browser
(headless Chromium): 48–73 m jumps recorded →watched → scrubbed/stepped → exported and
re-staged byte-identically, marks and slow-mo verified through the HUD. New E2E covers
record→watch→scrub→load→close (13 E2E total), 160 unit tests.

**M25 (2026-12-09):** ✅ Cross-engine replay equivalence in CI — the replay half of the
Phase 3 exit gate closes. Playwright now runs two projects: Chromium (all specs) and
Firefox (the replay suite). Gotcha recorded in the config: this Playwright version
silently ignores a top-level `browserName` in project entries — the lane ran Chromium
until caught by a `navigator.userAgent` probe — so the browser goes in `use`; and headless
Firefox blocks WebGL2 (`AllowWebgl2:false`), requiring `firefoxUserPrefs:
{'webgl.force-enabled': true}` to boot the game at parity with headless Chromium. A
canonical `esj-replay-v1` fixture (`e2e/fixtures/replay-proto100.json`, regenerate with
`pnpm --filter @esj/headless fixture:replay` — generator lives in `@esj/headless`, allowed
by the dependency graph) is asserted three ways in BOTH engines: browser decode →
canonical re-encode reproduces the fixture bytes exactly; every playback frame (exact
snapshots, same-phase interpolation, phase-boundary hold, clamping — a batched in-page
sweep, since per-tick CDP round-trips time out under software rendering) equals Node's
`stateAtTick` output as a JSON string, bit-for-bit; and the theater plays autonomously and
renders (38 fps Gecko). This is the real contract: playback is a pure read of quantized
file content, so no engine can drift a replay. Fixture added to `.prettierignore` as a
generated golden artifact (prettifying canonical JSON would destroy what the test
asserts). 19 E2E (16 Chromium + 3 Firefox), 160 unit tests.

**M26 (2026-12-09):** ✅ Weather & time-of-day staging — presentation-only by
construction: `apps/web/src/game/weather.ts` carries six `WeatherSpec`s
(clear/morning/overcast/dusk/night/snowfall — sky gradient, sun azimuth/elevation
around hill centre, hemisphere light, fog colour + `fogFarK`, tone-mapping
exposure, snowfall density). Nothing crosses into `@esj/sim`; wind remains the
sim's own business, replays and records are untouched. `@esj/web` staging only.
`'auto'` resolves from hill identity (`hashString('weather:'+hillId)` into the
table) — deliberately not the wall clock, so a hill looks like itself every run;
a pinned condition persists in `localStorage['esj-weather']` and the HUD select
shows `auto — <resolved>`. Snowfall is a camera-following wrap box
(`220×150×220 m`) of seeded octahedron flakes (budget 1600/900/350 × spec
density by quality tier); drift is a pure function of elapsed weather time, so
the theater replays it identically. Two hard lessons, both regression-guarded:
(1) **the shared RNG was biased** — `createRng` carried the widely copy-pasted
sfc32 variant that omits the output-feedback line (`c += t`), degenerates toward
a rotation and draws means 0.58–0.61 with even/odd parity skew; it hid by
cluster-flaking the snow layout out of the frustum. Fixed with corrected sfc32

- 12-draw warm-up + burst-statistics regression test; the wind stream shifts, so
  `e2e/fixtures/replay-proto100.json` was regenerated and all calibration bands held. (2)
  **point sprites never composite** under headless SwiftShader (proven: `readPixels` shows
  them, page screenshots never do) — snow is an `InstancedMesh` (the crowd/banners path),
  white `MeshBasicMaterial` with `toneMapped: false` (ACES otherwise pulls snow-white
  below the slope's albedo). `e2e/weather.spec.ts` (3 tests): auto resolves identically
  across fresh contexts and matches the HUD label; snowfall flakes reach the frustum
  (`snowInView > 0` — the gate that caught the RNG bug); pins persist across reload and
  the HUD select drives the engine (clear ⇒ 0 flakes). Also de-flaked the keyboard-takeoff
  spec: CDP key round-trips under software rendering can consume the entire ~2 s inrun
  between commands, so the whole keydown→charge→release→takeoff lifecycle now runs as one
  in-page rAF loop against the production `window` listeners, restart-and-retry on missed
  windows. 22 E2E (19 Chromium + 3 Firefox), 166 unit tests. Remaining Phase 3:
  Extreme/Sandbox modes with record quarantine, GameAudio audit.

**M27 (2026-12-09):** ✅ Extreme Challenge & Sandbox modes — Phase 3's mode scope closes,
record honesty intact. Extreme (`game/extreme.ts`, pure): the ladder is exactly the
flying+extreme hills sorted by size (Kulm → Planica → Vikersund → The Abyss); the bar on
each hill is the best jump of the deterministic legend field (`buildMeet(..., jumpIndex
0)`) — a real physics jump by a named rival, never an invented number — and the challenge
demands the distance _and_ a telemark. Entering extreme auto-selects the ladder hill and
the hill picker offers only the ladder. Sandbox (`game/sandbox.ts`, pure): labeled physics
knobs (gravity ×0.16–2.5, air density ×0.2–2.5, mass 40–150 kg, headwind bias ±15 m/s) fed
through `SimConfig.physicsOverrides/massKg/windOverride` — never silent edits of
calibrated constants — clamped on input, persisted, applied per new sim, with teaching
presets (Moon g, Jupiter g, Tailwind 12…). Counterfactual attribution is honestly disabled
under sandbox physics (the reference runs would explain the jump with numbers that never
applied), and sandbox jumps carry a canonical physics tag in the replay config hash
(`|sb:g…:a…:m…:w…`, appended only when present, so v1 standard-file bytes are untouched).
**Record quarantine** follows ADR-0007: entries carry `mode`; extreme/sandbox entries are
kept as tagged history but never rank (`isCompetitiveRecord` gates PBs, record flashes,
medals and headline stats; the record book says so). Verified live: sandbox moon-gravity
jump flies 47.5 m vs 44.3 m on the same passive earth jump; the quarantined entry says
`['sandbox'], ranked false` while the next ordinary jump ranks again. `e2e/modes.spec.ts`
(3 tests): ladder auto-selection + picker filtering + quarantine label, knob
clamp/persistence/quarantine/competition-again through the production UI, slider wiring
via real input events; a headless gate proves the gravity knobs work deterministically. 25
E2E (22 Chromium + 3 Firefox), 177 unit tests. Remaining Phase 3: GameAudio audit.

**M28 (2026-12-09):** ✅ GameAudio audit — Phase 3 closes. The audit checked `audio.ts`
against the design (§11) and against what the newer systems sound like, and fixed four
gaps: (1) wind _conditions_ were silent — an ambient bed now hisses during inrun/outrun
whenever the hill's wind blows (engine already samples it per frame); (2) weather (M26)
was inaudible — snowfall muffles the air layer's gain and band center (fresh snow
genuinely absorbs treble), overcast dulls slightly, and clear/night are honestly neutral;
(3) the takeoff had only a sine thump — a noise whoosh now rides it, scaled by push
quality; (4) crowd swell/cheer ignored venue size. Honest limitation recorded: the M19
planner builds near-equal crowd counts per quality tier (measured 1560–1800 instances
across all hills), so the size weight (crowdSizeK, floor 0.6/cap 1) is a true ±15 % rather
than a fabricated doubling — stand-size variety comes with crowd geometry work later. All
maps are pure + unit-tested; the WebAudio side gained `audioState()` (context state +
layer gains) so CI can prove the graph lives: `e2e/audio.spec.ts` records per-phase layer
maxima through one passive jump — rumble, gate tone, flight wind and crowd swell all spin
up from live sim state in headless Chromium — and asserts the mute path + persisted
preference across reload. No CC0 samples were needed; everything stays synthesized
(ADR-0008 spirit, licensing non-issue). Audio remains presentation-only: the sim never
sees it. 27 E2E (24 Chromium + 3 Firefox), 181 unit tests. **Phase 3 exit gate met**
(replay byte-stable cross-engine since M25, audio present + wired, both modes playable
since M27); weather and extreme/sandbox await a hardware playtest before Phase 4 starts.

## Phase 4 — Competitive multiplayer `[x]` — exit gate PASSED 2026-12-17

Authoritative Node server (rooms, lobbies, invite links), server re-sim validation with
documented tolerances, spectator streaming of snapshot feeds, leaderboards, Docker Compose
deployment for local/server hosting. Exit: two humans complete a validated 3-round
competition with spectating, including reconnects.

`ADR-0014` (accepted 2026-12-09): server-authoritative re-sim over WebSocket, replay v1 as
the wire format, measured validation tolerance, SQLite persistence.

**M29 (2026-12-09):** ✅ Multiplayer lobby slice — Phase 4 opens on accepted ADR-0014. New
pure package `@esj/net` holds protocol `esj-mp-v1`: JSON frames discriminated by `t`,
validated identically on both ends (malformed or hostile frames parse to null and never
reach logic), 5-char ambiguity-free room codes, sanitized names. New `apps/server`
(Node-native TS, one port: `GET /healthz` + WebSocket upgrade at `/mp`, `?spectate=1`
supported): transport glue only — all state lives in the pure `RoomBook`
(create/join/leave, join-order rosters, players cap 8 overflowing to spectators cap 32,
empty rooms deleted, snapshots are copies). Client `game/net.ts` `MpClient` is
presentation-only — like audio it never touches the sim, connects lazily (a page without
`?room=` opens no socket) and a dead server degrades to an honest `offline` note. The HUD
gained a Multiplayer panel: create/join, invite link `/?room=CODE` that boots straight
into the room under the pilot's saved name, live rosters with you-highlight, leave. Gotcha
burned in: mp wiring must attach at the _end_ of the engine constructor — the `connecting`
state notifies (rebuilds the snapshot), which crashed on the not-yet-built sim. Live
proof: two browser contexts meet through the production UI — host 'Alice' + guest via
invite link, rosters agree both directions. Raw socket smoke additionally proved spectator
routing, `bad-message`/`unknown-room` honest errors and roster shrink on disconnect.
`e2e/multiplayer.spec.ts` (3): meeting, honest failure + leave,
dead-server-never-touches-the-game (sim keeps its phases). 10 new unit tests (protocol +
room book), `pnpm dev:server` runs it. No sim/hills changes; wire format already equals
the archive format's vocabulary — submissions ride the same codec next.

**M30 (2026-12-09):** ✅ Rounds & submissions — multiplayer competes for real, and the
SERVER does the scoring. Protocol `esj-mp-v1` gained `ready`/`rematch`/`submit` frames and
a broadcast `match` view (phase, round, turn, ready marks, standings rows validated cell
by cell). A submission is the canonical `esj-replay-v1` document + the exact observables
the jumper scored with (distance, outcome, telemark quality, flight samples, tick-averaged
wind, judge seed): the server decodes through the strict v1 decoder, verifies the claim
describes exactly that replay (exact distance/outcome/telemark agreement + plausibility
bounds) and RECOMPUTES the FIS total itself with `@esj/scoring` — standings equal HUD
numbers without ever trusting a points claim; physics-origin validation stays honestly
documented as M31's re-sim job (the panel says so). `MatchBook` (pure, unit-tested):
everyone-ready start, turn rotation by round index (nobody always leads off), out-of-turn
refusal, leaver hands the turn over, solo matches allowed, rematch resets the board.
Engine side: my turn's finished jump auto-submits (replay + observables), and an arriving
turn while standing still auto-starts the attempt (mirrors pressing R) — guarded
one-per-turn, because the two-frame room/match broadcast let a stale "my turn" view launch
a phantom second jump (reproduced in E2E; server now pushes `match` before `room`, and the
engine marks each turn key consumed at restart/submit). HUD match strip: phase line,
YOUR-turn highlight, per-round distance columns, totals, Ready/Rematch, honesty note. Live
3-screen proof: two pilots + spectator watch standings update in real time;
`e2e/match.spec.ts` (2) plays a full server-scored round (incl. the jumper's own official
0.5 m rounding equalling the server's) and a rematch reset. Machine gotcha on record:
Ubuntu 26.04 mounts /tmp as a RAM tmpfs with a _hidden per-user quota_ (80 % of tmpfs
size; EDQUOT fires while `df` still shows free space — actions/runner-images#14777), and
it silently killed Playwright's in-process spec transpile and every screenshot write. A
disk-backed /tmp avoids it. The e2e script now runs light and `@heavy` (multi-browser
WebGL) specs in two passes with at most 2 workers — six Chromium contexts sharing
SwiftShader produced timing flakes, not product bugs.

**M30 LAN playtest (2026-12-10):** ✅ PASSED on real devices; three field bugs found and
fixed: the right HUD column was a pile of fixed-pixel anchors that collided once the match
strip grew (now flex-stacked); a mistyped room code — codes exclude the confusables
I/O/0/1 — was reported as a protocol error instead of "no room", and an invite link whose
code got lost in transfer silently no-oped (now: honest `unknown-room` answers everywhere,
panel opens on arrival, empty-code local note, server now logs every create/join). The
server log shows clean create/join/spectate sessions.

**M31 (2026-12-10):** ✅ Server re-sim validation — the trust story completes. A
submission now runs the full gate (`apps/server/src/matchscore.ts` → `resim.ts`):
strict decode → claim describes the exact replay (M30) → **physics anchor**: the
header config hash must reproduce the canonical config string for the declared
hill/profile/tick-rate/wind-seed/assist, so sandbox physics tags and hidden assists
die here and mp stays honestly competitive-only → **re-sim**: the server drives the
replay's RLE command stream through the production `@esj/sim` and compares every
pre-landing snapshot; on success its landing verdict (distance/outcome/quality) is
AUTHORITATIVE for the standings and the FIS total is recomputed from it. Verdict
authority is not a convenience: landing decisions are discrete over continuous
timing, so a float-ULP shift can legitimately flip a borderline call — measured at
157/405 harness jumps (all in the deliberately borderline `hold` policy; positions
still agreed to 5e-7 m when the verdict flipped: the sims agreed on WHERE contact
happened, only the call differed). Post-verdict frames are excluded from trajectory
comparison for exactly this reason — before that fix the landed-vs-crashed speed
branch (0.77 m/s) masqueraded as divergence. Tolerances are MEASURED, never
invented: permanent harness `pnpm --filter @esj/server measure:resim` drives 405
genuine jumps (every catalog hill × 3 profiles × 3 assists × 3 pilot policies)
through the production recorder: 0 failures, maxima landing 5.5e-7 m, position
1.5e-6 m, speed 8.1e-7 m/s, alpha 5.2e-7 rad — the replay format's 1e-6 quantization
floor; shipped tolerance 1e-3 (two-plus orders of margin). Cross-engine: three
Chromium-recorded jumps re-simmed by Node hit the same floor (position ≤ 5e-7 m,
landing delta 0) and all passed the production gate; style-claim samples ride
render-rate frames between snapshots, so the flight-corridor check allows measured
extremes (α +0.86°, wobble 0.002 at fps 4) padded to 5°/0.05/0.05 — inflation beyond
that dies. Protocol v1 gains `physics.assist` on submit + `bad-config`/`resim-mismatch`
error codes (shape validated by protocol, membership by domain — the join-code split
again). HUD honesty line upgraded: "Server re-simulates every jump and recomputes
every score". `matchscore`/`resim` unit suites + genuine-jump helper (`testjump.ts`)
pin the lies that die: header distance lie, fabricated document, hidden assist,
inflated style samples, tampered command stream. E2E: match.spec proves two Chromium
pilots pass the live gate with zero server refusals.

**M32 (2026-12-10):** ✅ Reconnects — seat identity, the exit gate's last letter.
Roster ids are now server-issued SESSION tokens: pilots play under a SEAT that
survives socket death, so standings, turn position and readiness belong to the
pilot, not the connection. Protocol stays `esj-mp-v1` — purely additive
optional fields (`join.session`, echoed `room.session`, `connected` flags on
roster entries and standings rows, honest `bad-session`/`seat-taken` answers);
an old client simply never gets reconnects. `RoomBook`: socket close marks the
seat disconnected and keeps the board (only explicit `leave` releases the seat
forever; a double join with one token evicts the older connection instead of
forking it; spectator dropouts stay ephemeral; the 8-player cap counts
simultaneous jumpers — absent seats wait at the door without blocking the
room; rooms live until their seats leave, which is honest for LAN hobby
scale and noted for M33 lifecycle work). `MatchBook` honesty: turns SKIP
absent seats (a missing jumper yields their round like a real missed call —
the cell stays visibly empty) but a pilot back before the round closes still
flies it; if nobody is connected the match pauses `waiting` instead of
silently burning rounds, and resuming on Ready never rewinds the round
counter (only `rematch` does — and entries are now keyed BY ROUND, so a late
jump lands in its true column instead of lying in the board); a disconnected
seat cannot hold the lobby ready-count hostage. Client side: the seat token is
persisted per room code (localStorage, 8 rooms max, private mode simply
forfeits reconnect), invite links reclaim the seat on boot, and a dead socket
keeps the room on screen with an honest "retrying" line and 1 s→15 s backoff;
`bad-session` (server restarted) rejoins fresh silently, `seat-taken`
withdraws quietly — seats are never fought over. A jump that LANDS during a
dropout queues its submission (latest wins) and rides the reconnected socket
right behind the reclaim; the engine's turn logic now reads the standings row
(my current-round cell empty = the room still waits for ME) with a
submission-in-flight marker, so a dropout can neither freeze the attempt nor
open the M30 phantom-jump hole again. 12 new unit tests re-pin the seat model
(reclaim/wrong-room/stale-token/eviction/cap, turn skip + return-in-time +
no-round-burn + resume-exactly-paused, round-keyed cells) — 224 green.
Live proof (heavy match spec, 3/3 green): Ada scores through the full M31
gate, her page is then KILLED; Bo sees "connection lost" on the roster while
her jump stays on the board byte-for-byte; a fresh browser context with the
carried profile storage re-enters through the invite link and the server
hands back the exact same seat id (`[esj-server] Pilot reclaimed their seat
in P86Y7`), Bo keeps the owed turn, and the match completes FINAL with both
pilots' jumps standing — zero server refusals.

**M33 (2026-12-10):** ✅ Live spectating — ADR-0014's snapshot feed lands.
The current jumper streams its own sim state (`pose` frames, ~12/s over 14
millimetre-quantised fields in a documented wire order, `POSE_FIELDS`); the
server relays ONLY the turn holder's frames (silently dropping every other
sender, ≤25/s per connection) to the rest of the room; watchers rebuild the
`SimState` and render the remote flight through the SAME scene path a local
jump and the Replay Theater use. Playback is jitter-buffered ~250 ms with
the engine's existing `interpSimState`: positions interpolate, phase
switches snap (never blending inrun into flight), and a silent stream FREEZES
on the last honest frame labelled "feed lost" — no invented motion. Waiting
pilots and spectators alike auto-follow whenever their own view is idle: the
waiting pilot watches the rival live in their own window (their sim provably
never launches — asserted in E2E) and then takes their own turn; the stream
ends exactly with the match. When the jumper flies a different hill, the
SCENE swaps to it visually and swaps back when the stream ends — visual
only: `hillId`, sim and physics stay local, so spectating can never contaminate
one's own jump. Trust model intact: pose frames are pure observation, trusted
only while the SERVER's match view names the sender as the jumper, so a
spoofed or stale stream cannot hijack anyone's view. Protocol stays additive
(`pose` validated both directions: field count, finiteness, |value| ≤ 5000,
known phases). `livefeed.ts` + 5 unit tests (mm round-trip, buffered
interpolation, frozen stall, empty/future-only buffers, phase snap) +
protocol pose validation — 230 unit tests.

Live proof (heavy match spec, 3/3 green): while Ada flies, BOTH the waiting
pilot and the spectator follow her live — their `followState()` names Ada,
the HUD strip reads "Watching Ada live", and both watcher engines are
provably still `stopped` (spectating never launches your own jump; the
waiting pilot watches the rival inside their own window, then takes their
turn). The follow ends exactly with the match (`followState()` → null at
FINAL), and the spectator stays a spectator through the standings. Server
log over the run: normal roster only — created/joined/spectator, zero
refusals.

**M34 (2026-12-10):** ✅ Persistence — history outlives the process. SQLite
through Node's built-in `node:sqlite` driver: zero new dependencies (the
AGENTS trade-off question never comes up), file-based durability by
definition. New `apps/server/src/records.ts`: a jump ledger and a
finished-matches table written as ONE atomic transaction the moment a match
reaches FINAL — built exclusively from server-side truth: cells that passed
the M31 re-sim gate, roster names, server FIS recomputation. Internal board
cells quietly gained a `hillId` (stripped from the wire view, so the
`esj-mp-v1` match format is unchanged) so every jump files under the hill it
was actually jumped on. Read path: additive `records` frames —
`{t:'records', hill}` → all-time hill top by server-computed points plus the
ten newest finished matches; any connection may ask (solo browsing needs no
room), throttled 4/s. The HUD's Multiplayer panel shows "Hill records"
(top 5 + recent matches), refreshed when the panel opens, when the hill
changes and when a match hits FINAL — pure observation, never game input.
Client laziness stays intact: opening the panel is a deliberate multiplayer
action that may open a browsing socket; a page that never touched
multiplayer still opens nothing, and offline queries queue for the next
connect. Rooms and seats remain process-lifetime (a restart forgets live
rooms — noted since M32; history is what survives, rejoining a dead room
code stays honestly "unknown room").
Proof: 6 unit tests (store ranking, per-hill isolation, newest-first
history, reopen-as-restart, rematch appends; strict records-frame validation
both directions; `recordData`/`justFinished`/wire-cell stripping); a new
heavy spec (`e2e/records.spec.ts`) boots a DEDICATED server on a spare port
with a scratch DB, plays a real fully-validated match, then SIGKILLs the
process — no exit handler, no checkpoint — and restarts it on the same file:
a reloaded, total-stranger page with no room and no cached state gets the
match back byte-for-byte off disk. Full suite 34/34 (27 light + 7 heavy),
236 unit tests.

**M35 (2026-12-10):** ✅ Hosting PREPARED — compose, not deployed. This milestone delivers
the files and proves them LOCALLY. `compose.yaml` + `deploy/Dockerfile.{server,web}`: the
mp server image is simply Node 24 + source (type stripping means no build step) with the
M34 history directory on a named volume; the web image is a Vite build shipped by plain
nginx — the client derives the ws URL from its own hostname:8787, so publishing both ports
needs no proxy config (`?mpserver=` still overrides). Local proof on this box (Docker 29):
both images build; `docker compose up -d` comes up healthy; the web page serves "Extreme
Ski Jumping"; a raw socket through the container completes the production handshake
(`welcome → create → room → leave`); the SQLite file lives in the volume and survives a
container restart; `docker compose down` left the volume, and the LAN dev environment
resumed untouched. The container also earned its keep: it caught a REAL dependency bug the
local install hid — `@esj/sim` was only a devDependency while `resim.ts` (the M31
production path) imports it; local pnpm hoisting masked it, an isolated prod install
crashed at boot. Declared correctly now. Remaining for Phase 4: the exit-gate LAN playtest
— two humans, validated 3 rounds, spectating, deliberate dropout.

**Playtest-readiness polish (2026-12-10):** ✅ Three UX items closed, all proven by the
suite. (1) _Restart honesty_: `welcome` now carries an optional process `boot` id
(additive protocol change; old servers stay parseable) and each stored seat keeps the boot
that issued it — so an invite link reopened after a server restart answers "Server
restarted — rooms live only while the server runs, so room XYZ is gone. Hill records
survived; join a fresh code." instead of blaming the player's typing; typo'd codes keep
the plain answer, and the diagnosis is client-local, never a wire code. The first design
failed its own E2E twice and taught two durable lessons: a GLOBAL "last boot seen" is
erased by any reconnect before the dead code is retried (stamp per seat instead), and the
server answers `bad-session` before `unknown-room`, so releasing a dead token must degrade
the seat to a boot-stamped memory rather than delete it. (2) _Spectator feed loss_: the
stalled strip now says how long and what still works — "feed lost Ns ago; holding the last
position, standings keep updating". (3) _HUD density_: long pilot names genuinely
overflowed the 300 px panels (flex/grid items floor at min-content); fixed with
`min-width: 0` ellipsis rules, invite URLs wrap anywhere and click-select whole, hover
titles show truncated names. Measured: 240 unit tests green; full E2E 27 light (6.1 min) +
8 heavy (6.3 min) green, the 8th being the live restart proof (create → SIGKILL → restart →
reopen invite → restart wording; a fresh wrong code still `unknown-room`). Server refusal
log over the runs: only the specs' own typo probes.

**Exit-gate blockers + fixes (2026-12-14):** ✅ The gate earned its keep — real humans
caught what automation could not see. (1) _A guest could not join_: the click-transparent
HUD layer exempted only buttons/selects/sliders, so clicking the room-code field hit the
CANVAS (E2E missed it because `fill()` skips hit-testing), and the game keyboard consumed
typed characters — room codes draw from letters that are game keys (V R C B L T), so
typing `ABV2R` left "A" while R restarted the game mid-code. Inputs and the invite URL now
take the mouse (URL selects in one click), keys stop at text fields, and Enter joins. The
regression spec drives real mouse and keyboard only. (2) _Honest flights were refused_:
the M31 flight corridor bound claim style samples (30 Hz telemetry cadence) by snapshots
taken every 60 ticks (4 Hz) — a pilot sawing on the pitch keys swings >5° between
documentations, and the server refused three genuine jumps ("style samples leave the
flight corridor"), stalling the match with only a cryptic note. The replay now documents
EVERY tick during flight (ADR-0006 cadence; honest claims are then provable by
construction — submissions grow to ~0.3–0.8 MB, inside the protocol's 2.5 M -char and 4
MB-frame caps), refusal codes carry the server's own reason in the panel, and a refusal
re-arms the turn so a new jump resubmits instead of freezing. Measured: new `saw`-policy
regression drives a full-pitch-reversal pilot through the production recorder + resim and
asserts the claim's alpha range exceeds the old corridor pad — a jump the old
documentation could not prove; 241 unit tests green, mp E2E
(lobby/typed-join/scored-round/rematch/reclaim) green with the denser replays. (3) _Free
do-overs_: R restarted a live MP attempt, so a pilot could discard bad jumps — even
crashes — at no cost, since the round waits for the jump regardless. A round now grants
ONE attempt per pilot: engine refuses any player-origin restart while a round is live (the
system launch at turn start is separate), the settings that restart (or swap the hill
being flown) freeze until the round ends — hill changes between rounds stay open — and the
cue reads "Jump stands — one attempt per round". E2E-proven: R after scoring is inert and
the hill selector disabled mid-round. (4) _Whose turn it is_: the answer lived only in a
tiny dim panel line — and "Ada jumping" lied while Ada hadn't started. A top-centre chip
now always says it ("YOU'RE UP — fly when ready" / "Ada is up"), standings mark the
current jumper with ▸, and Ready states name who is still awaited. E2E-proven on both
screens at round start.

**Exit gate (2026-12-17): PASS.** ✅ The retry after the fixes completed a validated
3-round competition between two players with **zero refusals** across the whole session.
The turn chip, live spectating and the scored board read clearly; a hill change between
rounds, a spectator browser, dropout + seat reclaim and the records after FINAL all
worked, and a server restart brought the records back off the same disk. The biggest
missing piece is tournaments and a persistent career — the Phase-5 scope (ADR-0015,
M36–M38).

## Phase 5 — Tournaments & career `[x]` — exit gate PASSED 2026-12-17

Direction (ADR-0015, 2026-12-10): solo fields are deterministic sim-driven AI jumpers —
the `@esj/headless` `KEYBOARD_HUMAN` model, skill-tiered by release σ, the same honest
automated pilot that drove the Phase-1 tuning gates — with server-verified ledger jumps
(M34) mixed in as ghosts. Solo career profiles live in browser `localStorage`;
authoritative MP history stays in the server's SQLite store. No accounts. AI opponents are
labelled as AI, and unlocks honor genuine (competitive-profile) results only.

- **M36 — tournament engine v1:** one complete Four-Hills-style format — several
  hills, aggregate standings, a qualification cut, an AI field with the human's
  turns interleaved; standings verified by E2E.
- **M37 — career v1:** local profile, unlocks by genuine results, a multi-weekend
  season arc built from M36 tournaments.
- **M38 — seasoning:** seasonal rankings, achievements, rivalries, ghost fields
  assembled from the M34 ledger.

Exit: playable multi-weekend career arc; tournament standings verified by E2E.

**M36 (2026-12-17):** ✅ Tournament engine v1 — Four Hills event playable solo
(ADR-0015). `apps/web/src/game/tournament.ts` is a pure, seeded engine: a
41-starter qualification on Oberstdorf (40 AI + you), cut to the top 30 —
elimination is honest and the cut line is drawn — then cup rounds on
Oberstdorf, Garmisch, Innsbruck and Bischofshofen; aggregate standings are
the CUP point sums, qualification only decides who lines up (the real rule).
Every AI jump is a real @esj/sim run scored by @esj/scoring (~1 ms each),
fully deterministic per event seed. The field is the measured keyboard-human
σ ladder widened for depth (timing σ 0.7→6.5 m — approximated AI skill,
labelled AI in the UI everywhere; roster: the five fictional M9 bots at
ladder slots plus 36 fictional fillers, a recurring circuit M38 rivalries
can inherit). Seeded bib draws interleave your turn in the field: rivals
ahead of you stand on the board at stage start, the field behind is revealed
only by your landing — no pre-read answer sheets. One attempt per stage once
scored (R moves the event on and swaps the hill before the next sim is
built); a mid-attempt R keeps the solo retry convention. Format
compressions — one qualification, fixed 41 field, seed-only bibs (real FIS
qualifies per hill with rolling start lists) — are stated in the module
header, not hidden. E2E learning: the M5 keyboard pilot diverges on HS137 at
software-render fps (α → 55°, FALL — and the first failed run was the engine
eliminating it truthfully, score arithmetic verified); the tournament E2E
pilot therefore flies the game's own M17 follow device with the elite α ramp
measured headless (band−1 early → band+7 late), and a missed cut is retried
as a player would, never faked. Verified: 11 unit tests (determinism, bib
reveal, both cut directions, one-attempt, cup-only totals, full-event sums)
plus two @heavy browser E2Es — elimination honesty (passive hop vs a legend
field → "Did not qualify" → R starts a fresh event on a new seed) and the
full five-jump arc (cup hill list pinned, displayed FINAL totals recomputed
from the raw `__esj.tourState()` cells); 252 unit tests green.

**M37 (2026-12-17):** ✅ Career v1 — a season you earn your way through
(ADR-0015). `apps/web/src/game/career.ts` is a pure, seeded career state:
seasons of three weekends, each weekend one full M36 Four Hills event, and
divisions mapped 1:1 onto the difficulty tiers (Club → Continental Cup →
World Cup → Legend) — the division IS the field, the selector is gone in
career mode. Unlocks honor genuine results only, reusing ADR-0007's
competitive-profile quarantine: a weekend counts toward promotion only when
flown clean (realistic profile, assist off, no mid-weekend swap — swaps are
captured as "mixed" and tag the weekend); tagged weekends stay in the
history as honest history with their REAL cup points, never as unlocks.
A weekend books the INSTANT its event decides (final or did-not-qualify) —
a true finish cannot be dodged by switching modes afterwards, and both
outcomes carry their honest rank; abandoning an undecided weekend replays
the same seeded event (solo retry convention, nothing booked). Promotion
needs a best CLEAN cup finish inside the division's top-N (15/10/8; Legend
is the top division); the season points list is game-defined and labelled
as such. Persistence: strict-versioned JSON in `localStorage`, corrupt or
tampered payloads (re-ordered season history, promotions without the
results backing them) decode to null → fresh profile; when storage is
unavailable the panel says "NOT SAVED" instead of lying. The initial seed
draws the wall clock once at profile creation (persistence layer, the
records.ts tsMs precedent) — every event seed thereafter derives from the
stored seed, so a career replays. Verified: 17 unit tests (determinism,
stale/double-booking guards, both promotion directions at the exact
threshold, tagged-P1-does-not-promote, full ladder walk to Legend, payload
round-trip + tamper rejection) and two browser E2Es — the season framing
(division locked, weekend counter, promotion line, reload persistence,
explicit reset) and the heavy arc where the follow-device pilot flies
weekend 1 for real and the BOOKED weekend's rank and cup points are
recomputed from the raw `__esj.tourState()` cell matrix, move the season to
"Weekend 2 of 3" on a new event seed, and survive a full page reload from
localStorage; 269 unit tests green.

**M38 (2026-12-17):** ✅ Seasoning — standings, rivalries, achievements and
ghost fields (ADR-0015). Every number is DERIVED from real results, and each
feature draws its honesty line explicitly. (1) _Season standing_: each booked
cup weekend now stores its decided aggregate board (rival names + real cup
point totals), captured at the booking instant and re-validated on every
decode — a reordered board, a YOU row that does not match the booked points,
a duplicated rival, or a board smuggled into a DNQ weekend all decode to
null (fresh). The division standing sums placingPoints over those boards for
CLEAN cup weekends only (same doctrine as promotion); weekends you did not
qualify for were never simulated against you and store no board — the panel
says so instead of inventing rival results. (2) _Rivalries_: head-to-head
W/L/margin against the five named fictional pros of the recurring M36
circuit, read from the same stored boards. (3) _Achievements_: ten
game-defined badges (win, podium, clean season, Legend, rival scalp, ghost
breaker…) that are a PURE VIEW — nothing is stored, so no tampered profile
can claim a badge its results never earned. Persistence bumps to payload v2;
existing v1 profiles migrate by ADDING the new fields as honestly-absent
(never backfilled). (4) _Ghost fields_: verified multiplayer jumps from the
M34 ledger now enter tournament/career boards as labelled GUESTS — real,
server-re-simmed flights (net client keeps the server's per-hill hillTop
answers; entering an event stage asks the history server, and starting a
competition event is the deliberate action that opens that read-only socket
— a dead server degrades to an honest offline note, never to invented
opponents). Guests never take cup slots (filling their absent rounds would
invent results); beating one in qualification — same hill, same rules — is
genuine and books as `beatGhost`; with none loaded the weekend honestly
records "not compared". Verified: 12 unit tests over the new pure logic
(board capture + five tamper vectors + v1 migration, standing sums and
determinism, rivalry arithmetic over real-engine boards, achievement
derivation, ghost helpers) plus three browser E2Es — the career heavy arc
now cross-checks the STORED board row-by-row against the raw cell matrix and
the panel standing/badges against it (3.0 min), and a new ghost E2E runs a
REAL one-round two-pilot server-validated match on Oberstdorf against a
scratch ledger on a spare port (:8787 untouched), proves the guests appear
labelled "cannot qualify" without occupying field rows, and pins the booked
`beatGhost` to the exact ledger-vs-cells arithmetic (two verified falls,
best −30.2 vs the hop's −37.9 → booked FALSE — the game refuses to claim a
win that did not happen); 278 unit tests green, tournament and records E2Es
regression-checked.

**Phase-5 exit gate: PASSED 2026-12-17.** Both gate letters stand on real-browser
evidence: the career heavy E2E flies weekend 1 with the follow device and recomputes the
booked board from raw cells before the season advances and survives a reload, and the
tournament/ghost/records E2Es re-derived standings from the cell matrix after every M38
change (the ghost E2E truthfully booked `beatGhost: false` when both verified match jumps
fell). Known honest limits recorded with the gate: the live ledger holds only `proto-100`
jumps, so cup-hill ghosts read "none yet" until someone plays MP on a cup hill; DNQ
weekends store no board and say "not simulated"; career v1 has no relegation; guests never
take cup slots.

## Phase 6 — Advanced & polish `[x]` — closed 2026-12-21 with M44

Decomposed into the roadmap's own items, in order (each closes with the repo's standard
evidence — unit tests

- real-browser proof + honest limits):

* **M39 — procedural hill generation research:** seeded generator as data,
  headless playability validation, sandbox integration.
* **M40 — replay sharing + ghost opponents:** replay files as shareable
  artifacts and flying ghost counterparts (reusing theater/spectate render
  paths).
* **M41 — advanced graphics options:** granular quality toggles beyond the
  three tiers.
* **M42 — accessibility pass:** input remapping, colorblind-safe UI,
  screen-reader-usable menus (design §12).
* **M43 — mobile/tablet evaluation:** touch/pointer audit, written as a
  gate-style record.
* **M44 — performance deep-pass:** profiling, WebGPU experiment **gated by ADR-0003**
  (experiment only — adoption needs its own decision).

**M39 (2026-12-17):** ✅ Procedural hill generation. `@esj/hills`
`generateHill(seed)` is a pure, deterministic hill factory for fictional
`proc:<seed>` hills — provenance `seed`, no wind-factor claims (M22 gate),
K sampled 95–200 strictly inside the documented rule anchors, every jitter
envelope MEASURED from the hand-authored catalog (generator header cites each
source). The seed is the hill's identity, so replays and shared seeds rebuild
it exactly — custom-hill portability without touching the replay format. The
research ran as a σ1.2 keyboard-human sweep (`cli.ts gen`, 60 hills / 540
jumps): **0 crashes, 0 no-finishes**, exit 25.5–28.5 m/s (inside the
catalog's bands), per-hill landing-median scatter ≤ 9.3 % of K. Two findings
rewrote the first draft: (1) the catalog's K-point angles follow a CENTER
HUMP around the documented rule line (+0° at K90/K200 anchors, +2.0…+3.1° at
K116–130 — measured from the catalog itself), not the straight interpolation —
sampling around the line scattered medians by ±17 %; (2) inrun LENGTH is not
a distance knob in this sim (+4 m left exit speed unchanged and shortened the
jump — honest negative result recorded in hill-catalog.md; inrun ANGLE is:
≈ +4.5 %/°). `@esj/headless` `calibrateGeneratedHill(seed)` applies the
catalog's documented fit methodology by machine (angle first, inrun angle as
second knob, invariants pinned): 49/60 hills inside ±2 % of K, p50 1.1 %,
worst 6.6 %, exit speeds still in band. Game integration is deliberately
sandbox-only: the engine refuses `proc:` ids outside sandbox (and parks you
back onto catalog data when leaving), the honesty label reads "seed-generated
hill — fiction; K-point band approximate (M39)", and the mp server
structurally refuses generated ids on resim (new regression test) — record
boards, tournaments, career and multiplayer stay curated. Verified: 13 unit
tests (determinism, 500-seed build/validate/x-monotonic sweep, catalog-rule
anchor checks, drop-ratio ≤ 0.07 from the catalog line, pinned playability +
calibration gates at measured thresholds, id-parse/clamp strictness, server
refusal) take the suite to 291; two browser E2Es fly generated geometry in
Chromium — a passive hop lands a scored QUARANTINED jump on seed 20261217
("Ironwall 206"), honesty labels verified in the DOM, refusal paths asserted
through production UI — and the modes/replay/jump specs regression-checked.
Remaining from the catalog's "editor" word: the calibration pass is a library

- CLI, not yet an interactive editor UI — scoped later in this phase.

**M40 (2026-12-17):** ✅ Replay sharing + ghost opponents (ADR-0016). A ghost is pure
presentation: `apps/web/src/game/ghost.ts` replays a recorded `esj-replay-v1` flight
through the same `stateAtTick` interpolation the theater already trusts — it cannot touch
the simulation — while the scene grew a translucent cyan `JumperRig` and its own
flight-path line beside the live jumper (camera keeps following YOU). Sync is structural,
not cosmetic: the ghost arms at the live takeoff tick and plays from ITS takeoff
one-for-one on the shared 240 Hz clock — the only comparison that means something — and
holds its final pose at the recording's tail instead of extrapolating physics nobody
simulates. Landing shows a signed delta against the ghost's recorded distance. Gates are
structural: ghosts fly in Quick/Training/Extreme/Sandbox only; ranking modes and live mp
rooms refuse them, and switching into those modes drops any armed ghost; same-hill +
same-tick-rate are hard preconditions (recorded coordinates ARE hill geometry) with honest
refusal messages; scoring, records and PB eligibility never see a ghost — the HUD label
reads "ghost … — visual pacing only, physics untouched". Sharing stays file-based (server
replay hosting would need infrastructure): window-wide drag & drop stages a .esjreplay on
the theater, which gained "fly against" — drop →watch → race in two clicks; generated
(M39) hills' replays ride along and inherit the sandbox gate. Verified: 6 unit tests (info
extraction, honest refusals, 1:1 tick mapping incl. fractional interpolation identical to
`stateAtTick`, pre-takeoff invisibility, tail clamp, re-arming); two browser E2Es — race
your last jump in Chromium (phantom captured mid-flight beside the live jumper, honesty
label in the DOM, signed delta after landing, tournament mode structurally drops the
ghost) and the drop → theater →fly-against pipeline through the production decode path —
plus replay/modes spec regression.

**M41 (2026-12-17):** ✅ Advanced graphics options. The three tiers stay as
presets; `apps/web/src/game/graphics.ts` (pure) layers granular overrides on
top: shadows (auto/on/off), render scale (0.5–2× pixel-ratio cap), world
dressing (sparse = 0.4× instance budgets, off) and snowfall suppression.
`resolveGraphics` returns the settings the scene applies plus _deviations_ —
overrides that actually differ from the tier preset, so an override that
coincides with the preset is never advertised as "custom". The scene applies
changes incrementally (materials recompile only on a shadow flip, dressing
and snow rebuild only when their budgets move), and `planEnvironment`'s third
scale parameter keeps the seeded layout: sparse is literally the same forest
cut short (prefix-stability proven in tests). Honesty in the UI: the tier
select keeps saying the tier, and the "Advanced graphics" disclosure grows a
chip listing exactly the active deviations until they return to auto. Workload
claims stay MEASURED, not asserted: `scene.gfxStats()` reports the renderer's
real pixel ratio, shadow flag and visible-triangle budget (the E2E asserts a
triangle drop above 10 % when dressing goes off); no fps numbers are quoted
from software rendering. Production-path finding: the HUD layer's
pointer-events whitelist lacked `<summary>`, so no human could have opened
the panel either — fixed in CSS, proven by a real click in the browser, not
`force: true`. Verified: 16 new unit tests (preset parity with the historical
tiers, override precedence, invisible-override honesty, stable-order codec,
junk in storage → presets, scale guards + environment prefix stability); two
browser E2Es — toggles driven through the HUD selects changing measured
renderer facts, chip appearing/vanishing honestly, and persistence across
reloads including a corrupt-storage degradation run — plus
weather/tournament/ghosts/jump E2E regression.

**M42 (2026-12-18):** ✅ Accessibility pass (design §12). _Remappable keys:_ every game key
moved out of the hardcoded switch into `game/bindings.ts` (pure data) — defaults reproduce
the historical scheme exactly, including aliases (W/S, B/L/Enter) and the previously
orphaned KeyM mute (now a real action, second listener deleted). The HUD Controls panel
rebinds a control by click-then-press; conflicts are REFUSED verbatim, never stolen ("V
already belongs to V-style"), reserved keys (Tab, Escape, browser shortcuts) stay with the
browser, and the codec persists deviations-only, junk-tolerant first-wins like M41's
tweaks. The help footer renders from the LIVE map — it cannot lie about keys. _Keyboard
operability (measured defects fixed):_ focused controls own their activation keys — Space
activates a focused button/summary (previously the game swallowed it), arrows operate a
focused select, and the range sliders were keyboard-unreachable (arrows were stolen into
pitch — fixed); Escape hands focus back; pointer-up blurs controls so mouse users never
strand game keys; remap capture pauses the game keyboard. A phantom-takeoff edge (Space
released off a focused button) was found and fixed at the queue level. _Screen-reader
pass:_ every visible HUD control carries an accessible name (E2E audits the live DOM),
outcome reads as a `role=status` live region, `:focus-visible` rings on all controls.
_Colorblind-safe UI, measured:_ the palette test parses the real CSS and computes WCAG
ratios worst-case (panel over the brightest scene pixel) — which FAILED at the old tokens,
so the panel went 0.62→0.88 alpha, `.dim` 0.55→0.68 and warn became pale amber #ffe98a;
all text tokens now clear 4.5:1, and good/warn stay luminance-separated under
Viénot–Brettel–Mollon prot/deut/trit simulation (1.56/1.90/1.69 — green+yellow alone was
1.37 under protanopia). Verified: 24 new unit tests (337 total); 3 browser E2Es —
accessible-name audit of the live HUD, Tab ring + Space-opens-menu with no phantom crouch,
slider/select keyboard ownership, and the full remap pipeline through the production UI
including a gameplay proof (crouch rebound to J: holding J charges the takeoff,
probe-measured; unbound Space touches nothing) — plus regression across all 14 other specs
(50 tests), including the "type the room code with real mouse and keyboard" test and the
jump pilot. Honest limits: theater transport keys stay hardcoded (the panel says so),
remapping an action drops its aliases (Reset restores them), no gamepad exists yet, and
crowd-cue subtitles remain open.

**M43 (2026-12-18):** ✅ Mobile/tablet evaluation — gate-style RECORD, by design an
assessment and not a touch UI (`e2e/mobile.spec.ts`, 4 tests). Measured under real
emulated touch (CDP `dispatchTouchEvent`, live hit-testing) on Pixel 7 portrait/landscape
and iPad Pro 11: the game **boots everywhere** (WebGL2, sim, HUD), real taps open
disclosures and focus the room-code field, and tablet portrait keeps **34/34 controls
finger-reachable** with every section open. But touch playability is **FAIL,
root-caused**: the jump itself is keyboard-only (finger hold across the whole inrun →
measured `charge 0`, `crouchHeld false`; the un-steered jump lands as `fall`), a
touch-only player is then stranded — zero HUD restart affordances exist (R only); pointer
flight modes die at the browser level (`touch-action: auto` →measured `pointercancel`
after a single move, while an in-page `touch-action: none` override streams 14/14 moves
with zero cancels — a CSS-level blocker, not fundamental); phone portrait pushes five
gameplay selects unscrollably offscreen (settings panel 1035 px on an 839 px viewport, and
the ghost panel dynamically covers the Controls summary); phone landscape strands 21 of 34
controls offscreen; and ALL tap targets sit under the 44 px guideline (17–29 px). Honest
limits: Chromium emulation only — iOS/Safari and native `<select>` sheets are unmeasurable
here, and no fps claims are made (software rendering). The record lays out options A
(declare desktop-only honestly), B (minimal touch playability, tablet-first: the existing
pointer modes plus hold-to-crouch/telemark/restart buttons and responsive settings) and C
(full responsive redesign); a touch scheme is gameplay surface, so nothing was built here.
The spec pins the defects as labelled tripwires: the day a touch scheme lands, they fail
and force this record to be re-written.

**Follow-up (2026-12-21):** ✅ Option A implemented — the honest desktop-only stance.
Presentation-side only: a `role=status` notice on touch-primary devices ("needs a physical
keyboard … touch play is not supported", CSS-gated to `(pointer: coarse)` so desktop never
sees it — the width-based trigger was rejected as dishonest since a narrow desktop window
has a keyboard), tap-to-dismiss persisting in `esj-device-note`; `.panel-tl` capped to
`calc(100svh - 28px)` (vh→dvh→svh, border-box — the first attempt overshot the fold by
exactly the 20 px content-box padding, caught by the audit) and made scrollable with
pointer-events + overscroll containment, so portrait AND landscape phone can no longer
strand settings (measured: panel bottoms 825/398 px inside the folds, `stranded: []` in
all four scans, and short desktop windows get the same hatch); and `touch-action: none` on
the scene canvas — the same measured swipe that used to die at `pointercancel` after 1
move now streams 14/14 moves with zero cancels into the game. Explicitly NOT changed
(tripwires stay pinned): touch still cannot charge/press/restart, tap sizes stay under 44
px, phone-width panel overlaps remain — A promises no touch playability. Verified: mobile
audit rewritten to the post-A contract, 6 tests green (notice show/dismiss/persist,
desktop hidden included; three straight full runs); desktop regression across ALL 16 E2E
spec files — incl. the real mouse+keyboard room-code test and the jump pilot (13/13), unit
suite unchanged at 337. Options B/C remain open.

**M44 (2026-12-21):** ✅ Performance deep-pass — measure first, optimize what the numbers
justified, hardware-independent facts only (software rasterization forbids fps claims:
doctrine honored). M44 grew its own instrumentation: a pure `FrameRecorder` (bounded ring,
nearest-rank percentiles, 8 unit tests) + `GameScene.perfStats()`/`sceneInventory()` (real
`renderer.info`, shadow-caster load, per-object triangles) + engine frame segments
(`sim/mp/predict/prep/scene/snow/render/audio/hud`) behind an explicit
`__esj.perfReset()/perfReport()` window — zero cost while off. A headless CPU bench (REAL
numbers: 300 seeded catalog jumps = 17.1 ms/jump ≈ 2.1 µs/tick → the per-frame sim is ~8
µs at 60 fps) ruled the simulation out as a bottleneck, and the browser windows then
located the workload: static scenes were still paying full shadow redraws (~10 draw calls +
12.9 k–22.6 k tris every frame — measured as the shadows-off delta), props were per-mesh
(the hill group alone was 24 draw calls: 19 inrun posts + 11 mountain cones), and half
every tree trunk's triangles were caps that can never be seen. Implemented
(presentation-only, sim untouched, tiers stay presets): shadow-map gating
(`autoUpdate=false` + dirty gate over phase edges, camera switches and scene mutations — a
stopped world redraws zero, pinned by a redraw COUNTER in `e2e/perf.spec.ts`, and the same
spec asserts every moving frame still redraws); instanced posts+mountains with identical
transforms (hill inventory 24→9 meshes); openEnded trunk geometry −8 tris/tree (medium −8
336 / high −14 816 tris, matching tree counts exactly — caps flush on the floor, inside
the crown, camera never under the floor); dispose hygiene — `disposeGroup` had matched
only `THREE.Mesh`, so rail/tick LINES kept undisposed geometry+materials (both invisible
to `renderer.info`) and label textures leaked because `Material.dispose()` does not
release maps — the measured leak: +8 textures over two churn cycles on HEAD (stash-run
probe), +0 here; now bounded for good (geometries −7 from instancing, textures ≤ +1
pinned), and the program cache plateaus at 24 after both 2 and 3 cycles (bounded variant
cache, pinned ≤ 30); direct-array snowflake matrices (identical numbers);
update-range-limited replay/ghost trail uploads (monotonic tail rewrite, swaps reset
counters so a stale prefix cannot survive — the ghost/replay specs stayed green); overlay
scratch vectors; one `snowStats()` per probe; `powerPreference: 'high-performance'`. NOT
done with reasons: predict throttling (measured p95 ≤ 0.2 ms — the causal spine stays
per-frame for free), openEnded crowns (hole would read from low angles), a
jumper-following shadow volume (crisper but a VISUAL change), per-tier MSAA (needs context
rebuild). Net workload after: low 32→22 calls / 22.9 k→19.9 k tris; medium idle 31→28
calls, flight 39→33, triangles 65.7 k→57.5 k (−12.6 %); high 38→35 / 110.7 k→96.0 k (−13.2
%). `e2e/perf.spec.ts` pins the measured budgets (per-tier
calls/triangles/programs/textures, ≈40 % calibration headroom — workload REGRESSION
catchers, not hardware promises). Screenshots confirm the look is unchanged. Verification:
`pnpm verify` green (unit 345/345); canonical `pnpm test:e2e` 47/47 non-heavy in one clean
pass + @heavy 10/12, the two 3-context `match` timeouts (external CPU bursts, load 17–34
on this shared host) proven green solo in a quiet window (2/2) — every E2E test green on
the final tree. ADR-0003 untouched — NO WebGPU experiment was run. **Scope closure
(2026-12-21): feature-complete with M44** — the WebGPU experiment, touch options B/C and
the shadow/MSAA backlog are parked.

## Phase 7 — Critical quality pass `[x]` (2026-12-21)

An independent critical review of playability, graphics, posture and controls (screenshots
plus a measured gameplay audit and a measured HUD audit) found 21 concrete defects. Work
lands in packages, each committed green:

- [x] **WP1 — gameplay correctness:** inrun crouch parity with the bots, takeoff
      plumbing (late window reachable, early presses honest, passive hop = "NO PUSH"),
      landing rule (two-footed landing is a style deduction, not a fall; small hills
      landable), records need a standing landing, input hygiene.
- [x] **WP2 — control scheme + flow:** start bar, one-button go · jump · land, takeoff
      timing bar, attitude-hold keyboard flight, auto V, time-to-contact telemark cue,
      persisted choices.
- [x] **WP3 — HUD redesign:** menu drawer, minimal flight HUD, lower-third result band,
      one button/typography system, layout bug fixes.
- [x] **WP4 — articulated jumper + contact shadow.**
- [x] **WP5 — terrain & venue:** terrain heightfield, elevated inrun, grounded fences and
      boards, landing-hill markings.
- [x] **WP6 — cameras + lighting.**
- [x] **WP7 — docs, E2E, perf budgets, final pass.**
- [x] **WP8 — remaining weak spots (2026-12-22):** lag-free camera follow and ground-aware
      framing (athlete clear of the result band and HUD cue), terraced stands off the
      flight background, judges' tower, steel inrun, far-fence distance boards, snow grain
      / groomed hill / snowy spruces / rocky peaks.

## Phase 8 — Balance, start bar, new hills `[x]` (2026-12-23)

Scope: every run starts on the bar and only on the player's press; balance in the air; mechanics
between realistic and arcade; a ribbon that can be hidden; an HS5000 that flies (nobody got past
200 m); more famous and more fictional hills.

- [x] **WP9 — start on the bar at the top**, always on the player's press; ribbon toggle.
- [x] **WP10 — Sport profile with balance dynamics** (ADR-0017), older profiles pinned bit for bit.
- [x] **WP11 — controls, gauge, gust warning, tumble animation, fall explanations.**
- [x] **WP12 — wind zones, The Kilometer HS1000, a flyable The Abyss HS5000.**
- [x] **WP13 — eight real hills** from FIS certificates (Harrachov reconstructed), Vikersund renamed.
- [x] **WP14 — four fictional places** with themes of their own, grouped menu, badges.
- [x] **WP15 — docs, E2E, performance.**

## Phase 9 — A calmer balance, the high summits (2026-12-23)

Scope: a balance that feels natural to hold, a view that never shakes, and three summits: Mont
Blanc, K2 and Mount Everest.

- [x] **WP16 — settled zone and calmer controls** (ADR-0017 amendment), casual player in the gates.
- [x] **WP17 — no shaking**: camera tremble and sine flutter removed.
- [x] **WP18 — Mont Blanc HS2000, K2 HS3200, Mount Everest HS8849** with two themes.

## Phase 10 — Czech interface, balance drill, dependable heavy tests (2026-12-23)

Scope: a Czech option, heavy tests that do not depend on the host, and a drill purely for balance.

- [x] **WP19 — cheap graphics for the `@heavy` specs** (`e2e/storage.ts`).
- [x] **WP20 — Czech interface** (ADR-0018).
- [x] **WP21 — Balance only drill** with five wind levels.

## Phase 11 — People, the jumper and the look of winter (2026-12-23)

Scope: spectators that look like people, a jumper the player can dress, and a believable winter.

- [x] **WP22 — people**: figures with clothes, flags and moods, animated in the vertex shader; coaches,
      judges, camera crews, hill crew and fans along the run-out.
- [x] **WP23 — winter**: ragged spruces, per-pixel snow, a sky with clouds and stars, neutral tone
      mapping with all lights retuned.
- [x] **WP24 — the jumper**: a modelled body dressed from `JumperLook`, cast shadow, ski tracks and
      spray, the "My jumper" editor with a turntable.

## Phase 12 — Real surroundings (2026-12-23)

Scope: every real hill in its real land, recognisable at a glance (ADR-0019).

- [x] **WP25 — terrain** from the Copernicus elevation model, baked per hill, drawn in a pass of its
      own; towns, lakes, woods.
- [x] **WP26 — venues as data**: position, bearing, landmarks, inrun types, neighbouring jumps, lifts.
- [x] **WP27 — opening flight** over the venue.

## Phase 13 — Athletes and abilities (2026-12-23)

Scope: choose who to jump as, and rivals who differ (ADR-0020).

- [x] **WP28 — the field**: fifty men and forty women with altered names, looks and traits of their own;
      renaming, names as a file.
- [x] **WP29 — abilities**: four zero-sum traits in the simulation, balanced by a gate, carried through
      replays, config hash and the server's re-simulation.
- [x] **WP30 — boards per jumper**, rooms on equal terms by default, new careers on the new field.

## Phase 14 — The event as a broadcast, World Cup season (2026-12-23)

Scope: see the rivals jump, know what it takes to lead, and jump a whole winter.

- [x] **WP31 — broadcast**: rivals' jumps flown again in start order with camera cuts, at 1×, 2× or 4×,
      one by one or straight to the player; all, only the important ones, or none.
- [x] **WP32 — graphics on screen**: name plate, result with judges' marks, leaders so far; the board
      never shows a jump that has not been on the air. The line to beat on the slope.
- [x] **WP33 — slow motion** of the player's takeoff and landing after their jump.
- [x] **WP34 — World Cup season**: twenty events on the real hills, fifty men or forty women, thirty in the
      second round, points for thirty places, the Four Hills counted on their own.

## Phase 15 — Evening competitions, controllers (2026-12-23)

Scope: jump under floodlights, and with a gamepad in hand.

- [x] **WP35 — evening**: the hill in the light of its masts, dark around it, stars, lit windows and
      towns, floodlit landmarks; eight events of the season are held in the evening.
- [x] **WP36 — controllers**: the browser's standard layout; one button goes, jumps and lands, the stick
      balances smoothly, the cross walks the menus; hints name the buttons in hand. No vibration.

## Phase 16 — Groundwork (2026-12-24)

Scope: room for the phases below, and the faults found on the way.

- [x] **WP37 — modules**: the engine's view types, preferences, broadcast, event boards and dev hook, and
      the parts of the HUD, live in files of their own.
- [x] **WP38 — CI**: `pnpm verify` runs on every pull request.
- [x] **WP39 — faults**: a recording from another hill no longer moves an event off its hill; a reverse
      start order counts every round; the server measures the wind of a submitted jump itself.

## Phase 17 — Sound and atmosphere (2026-12-24)

Scope: stands full of people one can hear, and an announcer.

- [x] **WP40 — the crowd**, baked from CC0 recordings, follows the flight and takes the landing.
- [x] **WP41 — the announcer**, with the voice of the player's own device; volumes in the menu.

## Phase 18 — Start gate and traffic light (2026-12-24)

Scope: a decision before every jump of a competition (ADR-0021).

- [x] **WP42 — physics and points**: start gates below the top one and the wait on the bar as an optional
      part of a run; points measured on every hill.
- [x] **WP43 — jury and coaches**: the gate follows forejumpers and the length of the jumps, the better rivals
      ask for less inrun, the player can as well.
- [x] **WP44 — the light**: yellow, green, red by the wind over the slope; the wind shown at five places.

## Phase 19 — Teams and championships (2026-12-24)

Scope: jump for a nation, and for medals.

- [x] **WP45 — team events**: four jumpers in two rounds, mixed teams, pairs in three rounds; jumped as one
      member or as all of them; invented reserves give every nation a team.
- [x] **WP46 — on the air**: group after group, the board and the line to lead by nations.
- [x] **WP47 — championships**: ski flying in four rounds and as a team, Winter Games with four events, medal
      table, podium. Stored after every event, apart from the World Cup season.

## Phase 20 — Daily challenge (2026-12-24)

Scope: one jump a day against friends, without a server (ADR-0022).

- [x] **WP48 — the day**: hill, wind, weather and gate from the date, three attempts, calendar and streak.
- [x] **WP49 — friends**: a small file with the inputs of a jump, flown again and scored by whoever opens it;
      their jump as a ghost.

## Phase 21 — Phones and tablets (2026-12-24)

Scope: the whole game without a keyboard (ADR-0023, replaces option A of M43).

- [x] **WP50 — fingers**: lean by dragging, tap and button for takeoff and telemark, buttons for everything
      that had only a key, hints for hands.
- [x] **WP51 — small screens**: pages instead of panels, targets of 44 px, safe areas, the turn hint.
- [x] **WP52 — the device**: quality that finds its level, full screen, wake lock, sound after a tap, a lost
      graphics context, icon and manifest.

## Phase 22 — Fair wind points (2026-12-25)

Scope: equal jumps in unequal winds score alike (ADR-0024).

- [x] **WP53 — measured slopes** on every hill instead of the published factors; next to none on the flying hills.
- [x] **WP54 — versions of the points**: older records kept apart, in the browser and on the server.

## Continuous re-evaluation

Roadmap is revised whenever playtests or research invalidate assumptions — findings are
recorded as ADRs or dated notes at the bottom of this file.

### Revision notes

- 2026-12-07: v0.1 established with ADRs 0001–0009.
- 2026-12-07: M5 delivered browser prototype; automated pilots are frame-pacing-bound
  under software rendering — keyboard-timing asserts live in the headless suite, E2E
  asserts wiring + HUD. Integrated-GPU FPS gate pending a hardware run.
- 2026-12-07: **Phase-1 exit gate attempted and failed** (FPS sub-gate passed on real
  hardware). Landing/telemark read and causal input→distance feedback identified as the
  repair targets; Phase 2 blocked until a fun-repair spike re-passes the gate.
- 2026-12-07: **Defect pack** from the gate post-mortem — telemark presses were
  cue-firable at takeoff, latched ungated in the sim, and routine telemark loads misread
  as load-based jump-outs, so the reward outcome was unreachable for every player. Fixed
  with regression tests + `KEYBOARD_HUMAN` tuning model. Realistic-profile detune question
  still open.
- 2026-12-07: **Phase-1R re-gate PASSED** (LAN playtest of the causal-feedback build).
  Phase 1 closed; the causal-feedback spine is mandatory going forward. Phase 2 starts
  with M7 (FIS rules + scoring).
- 2026-12-10: **Phase-5 direction set** (ADR-0015): solo fields are
  `KEYBOARD_HUMAN`-driven AI jumpers with M34 ledger ghosts as seasoning; career profiles
  live in `localStorage` while authoritative MP history stays server-side (no accounts);
  build order is tournament engine → career arc → seasoning.
- 2026-12-21: **Scope closure: feature-complete with M44.** The ADR-0003 WebGPU experiment
  was not run and stays behind its gate; touch options B/C (M43) and the
  shadow-volume/MSAA backlog (M44) are parked, documented, not built. Any future work
  needs a roadmap revision.
- 2026-12-21: **Phase 7 opened — critical quality pass.** An independent review and fixes
  of playability, graphics, posture and controls.
- 2026-12-22: a screenshot review left a list of remaining weak spots → Phase 7 WP8.
- 2026-12-23: the four `Fly` options were not self-explanatory. Renamed (Keys: steady /
  raw, Mouse: point / push) and the menu now explains the selected one. Behaviour and
  stored setting values unchanged.
- 2026-12-23: **Phase 8 opened** (balance, start bar, new hills) after playtesting Phase
  7: one balance axis, a new default physics profile, HS1000 next to a repaired HS5000,
  fictional hills of the "other physics" and "crazy weather" kind.
- 2026-12-24: **Phases 16–21 opened**: sound, start gates with a traffic light, team events and
  championships, a daily challenge, and touch play (M43 option B and more). Hosting stays outside.
