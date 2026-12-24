# Extreme Ski Jumping — Game Design Document

Version 0.1 · Status: living document

> This document describes the game we are building. §Open Decisions tracks what is still
> unresolved.

## 1. Vision

A browser-native ski jumping game with **believable flight physics** that anyone can play
in seconds — and a deliberate escalation ladder from a 20 m rookie slope to a 5 km leap
across an abyss. The tension is always the same: _master the flight, survive the landing._

### Design pillars

1. **The flight is the game.** The jump is a continuous control struggle against real
   aerodynamic forces — not a scripted animation with quick-time events. Every meter
   emerges from the simulation.
2. **Every jump tells a story.** Takeoff timing, a wobble you barely damped, the last
   10 meters before the crash landing — the game shows you _why_ it happened (telemetry,
   replay, post-jump analysis).
3. **Easy first jump, lifetime to master.** First jump lands within seconds with assists
   on; perfecting takeoff windows, V-style efficiency and telemark on real hills is years
   deep. Skill — never statistical gacha — drives progression.
4. **Spectacle is honest.** Extreme hills are openly fiction with clearly labeled
   physics switches. Real hills stay calibrated to reality. We never blur the line
   between the two.

## 2. Core loop (single jump)

1. **Preparation** — at gate: wind readout, hill record, personal best, chosen camera.
2. **Inrun** — crouch/posture timing sets exit speed; too early/late costs speed or
   stability.
3. **Takeoff** — a timing window ~100 ms before the table edge; impulse magnitude and
   direction depend on charge and timing. The highest-frequency skill moment.
   Implemented (M13→M14): the window is made readable — a pulsing gate on the inrun track
   at the profile's ideal release point, a ±~100 ms graded band (τ 0.15 s, impulse floor
   0.4), late releases graded through a short on-surface hold-off, and an instant
   post-takeoff flash reporting ms and push quality (ADR-0010).
4. **Flight** — player manages angle of attack (torso pitch), V-style opening, and
   stability. Since M16 the efficient comfort corridor **rises** through the flight
   (≈ 26° at takeoff → ≈ 36° at landing [~]): piloting means continuously tracking the
   moving band — too low bleeds lift, too high bleeds drag, past the edge comes stall
   (ADR-0011). Disturbances (gusts, takeoff imperfections) require active damping.
5. **Landing preparation** — flatten posture, commit to telemark stance at the right
   moment.
6. **Landing / crash** — clean telemark, jump-out, or fall; severity depends on
   slope-relative impact velocity and stance quality.
7. **Result** — distance, style points, telemetry highlights, personal-best check.
8. **Restart in < 1 s** — the loop's heartbeat. Since M15 the restart also joins the slide
   mid-inrun (real start-gate shortcut): ~3.5 s to the gate instead of ~7 s of dead track,
   with the same deterministic physics. Running under all of it since M15: procedural
   atmosphere audio (ski rumble, speed wind, gate cue, impact + crowd) and a camera that
   widens at takeoff and gives way once at touchdown, both driven by sim state, never
   driving it. The view never shakes.

## 3. Controls (keyboard + mouse flight, gamepad later)

Phase 7 (critical review, 2026-12-21): **one button for the whole rhythm** — the default
scheme asks for a single key (`Space`) at four moments and trims the flight with two
arrows. The chores that were never a skill (holding the inrun crouch, holding V the
whole flight) are sent automatically as ordinary, recorded sim commands; the classic
behaviour survives as explicit options in Controls.

| Moment / action       | Default (Phase 7)                                         | Classic option                    |
| --------------------- | --------------------------------------------------------- | --------------------------------- |
| Leave the start bar   | `Space`, always; the bar sits at the top of the inrun     | —                                 |
| Inrun crouch          | automatic (same tuck as bots and the calibration runner)  | —                                 |
| Takeoff               | `Space` at the blue gate (timing bar + 3-beat countdown)  | Hold `Space`, release at the gate |
| Balance (Sport)       | `↑` leans back, `↓` leans forward                         | Mouse: cursor height leans        |
| Flight attitude (old) | `↑`/`↓` trim a held attitude target (Keys: steady)        | Keys: raw (bang-bang) · mouse     |
| V-style               | opens automatically 0.3 s after takeoff                   | Manual: hold `V`                  |
| Telemark              | `Space` on the LAND cue (`B` / `L` / `Enter` aliases)     | —                                 |
| Next jump             | `Space` or `R` (1 s after touchdown): back to the bar     | —                                 |
| Flight ribbon         | `G` shows or hides it                                     | Advanced graphics                 |
| Camera cycle / set    | `C`, `1`–`6`                                              |                                   |
| Debug overlay · sound | `O` · `M`                                                 |                                   |
| Replay theater        | `T` (`SPACE` play/pause, `←`/`→` frame-step, `Shift` ×10) |                                   |

The jumper sits on the start bar at the top of the inrun before **every** jump and leaves
it only on the player's press. In a multiplayer turn the run starts by itself after 20 s,
so nobody can stall a room. Takeoff presses earlier than the sim's 12 m press window are
refused visibly ("too early") and stay live; a jump with no press reads "no takeoff push".
The timing bar and the action cue update every rendered frame, not at the ~8 Hz HUD
refresh. The telemark cue fires on predicted time-to-contact ≤ 0.42 s, so a human reaction
lands the press near the sim's quality peak.

**Sport, the default since Phase 8, is a balance game** (ADR-0017): near the middle a
balanced body holds itself; gusts and a mistimed push throw it out, and from there the air tips
it over unless the player leans against it. A gauge rides beside the jumper every frame, its
arrow names the way to lean, and gusts are announced 0.8 s ahead by a chip and by snow
streaks. Losing balance is a tumble and always a fall; the result says why (late takeoff,
gust, unsettled landing). Three unassisted falls in a row suggest the Standard assist.

In the older profiles flight steering is selectable (`Fly` in the HUD, persisted; the menu explains the selected
mode in one or two sentences with the player's own keys): **Keys: steady** —
the Phase 7 default: the arrows trim a held attitude target that the delay-safe follow
loop flies (measured headless: no input 87.5 m, a reaction-delayed trimming human
90.6 m, ideal 94.6 m on HS100 — a skill gradient without the old stall cliff), **Keys:
raw** (classic bang-bang rate), **Mouse: point** (follow mode), or **Mouse: push** (drag
mode: vertical pointer velocity = pitch rate). In follow mode
(M18, ADR-0013) the pointer **aims relative to the corridor ribbon**: screen centre
means "ride the racing line", offset from centre is offset from it in degrees, and a
delay-aware follow loop flies the ski there — the task is aiming at something you can
see, not matching an instrument. The mouse modes exist because keyboard bang-bang has
no finesse channel for the rising style corridor (ADR-0012). Mouse modes also move the
camera behind the jumper so the response is visible; rhythm keys cluster under one
hand (`Space`/`V`/`B`) so the steering hand never leaves the mouse.

Design intent: at most ~4 simultaneous interaction axes so the game is playable
one-handed, while mastery comes from _when_ and _how_ precisely, not from APM.

### Difficulty & assists

| Assist                        | Beginner                           | Standard      | Expert       |
| ----------------------------- | ---------------------------------- | ------------- | ------------ |
| Takeoff timing guide          | visual + widened window            | visual marker | none         |
| Stability damping             | strong                             | light         | none         |
| Balancing (Sport)             | done for the player                | half          | none         |
| Landing helper                | auto-telemark window shown + slack | shown         | none         |
| Wind forecast detail          | full graph                         | gate readout  | gate readout |
| Disturbance magnitude (gusts) | 0.5×                               | 1×            | 1×           |

Assists modify input interpretation and disturbance scaling — they never silently alter
physics (ADR-0007). Records are tagged with assist level.

### Daily challenge (Phase 20, ADR-0022)

Every date has one hill, one wind, one start gate and one weather, the same for everybody. Three attempts,
the best counts; an attempt is spent on leaving the bar. The panel keeps the attempts, a table with friends,
the last two weeks and the days in a row. _Send my jump_ hands over a small file (or opens the share sheet
of a phone), _Copy the message_ a few words for a chat. A friend's file is dropped anywhere or opened from
the panel: the game flies the jump again, scores it itself and lets the player race it as a ghost. An older
day can still be played, it just does not count in the row. `?daily=2026-12-24` in the address opens a day.

### Teams and championships (Phase 19)

A **team event** adds up the jumps of four team mates in two rounds, two women and two men in the mixed one,
or of two in three rounds. Twelve nations start (sixteen pairs), eight reach the last round. One jumper of
every nation jumps in a group; the first round goes by the strength of the nations, later ones in reverse
order of the standing, drawn up again before every group. The player closes the team, or jumps for all of
its members with their looks and abilities. Nations with too small a field are filled up with invented
reserves (`packages/athletes/src/reserves.ts`), who start nowhere else. Groups without the player are shown
like the rest of a broadcast and lead on by themselves; `R` goes straight to the player's next turn.

**Championships** are stored after every event. The Ski Flying Championships take four rounds on one of the
five flying hills (forty start, thirty go on), then the teams. The Winter Games hold the normal hill and the
mixed event in Frenštát, the large hill and the pairs in Liberec. The three best stand on a podium with a
fanfare, and a table counts medals by nation. The name avoids the protected one of the real Games.

### The start gate (Phase 18, ADR-0021)

In a competition the jury sets the start gate and the light decides when the way is free. `←` asks for a
lower gate, up to five below the jury's, `→` takes it back: less speed, a shorter jump, more points, and
the points of the request are lost short of 90 % of the hill size. The card shows the wind at five places
down the slope and the corridor it has to stay in. Space during yellow or red is remembered and obeyed on
green; ten seconds of green unused send the jumper off, unless the menu is open. Outside competitions the
gate is a free choice without a light. The menu can switch all of it off.

## 4. Failure design

Failure is content, not punishment: ski-tip catch → wobble cascade → crash tumble with
physics-driven slide-out, distance penalty, no run loss beyond the jump itself. Crashes on
HS1000+ are spectacular and part of Extreme Mode's humor. Recovery minigames are **not**
planned — the sim's own dynamics decide survival.

## 5. Physics philosophy

See `docs/physics.md` for the model and calibration plan. Gameplay implications:

- Takeoff timing/mechanics → biggest single distance lever.
- Angle-of-attack management → sustained glide efficiency; stalling and buffeting exist.
- V-style opening → large lift/drag payoff with stability risk if opened wrongly.
- Wind is meaningful and visible; headwind rewards, tailwind punishes (like reality).
- Landing slope geometry matters — steeper landing hills forgive more speed.

Tuning profiles: `sport` (default since Phase 8: realistic aerodynamics plus balance, livelier
wind and a more demanding landing), `realistic` (calibrated), `arcade` (forgiving coefficients,
stronger takeoff, milder gusts), `extreme` (fictional-hill physics with optional labeled switches).

## 6. Game modes (build order = spec roadmap)

1. **Quick Jump / Training** (Phase 1–2): hill + conditions picker → jump → instant retry;
   detailed feedback panels in Training.
   Implemented (M13): Training mode with four drills (land-on-K, telemark, quiet-flight,
   all-in-one). Drills judge the real jump's observables — never a separate minigame, in
   keeping with the "minigame-free progression" principle; no records/points in training.
   Phase 10 adds **Balance only** (Sport physics): the run starts 2.5 s before the edge, the
   takeoff presses itself, and the verdict is the share of the flight in the green of the gauge
   (80 % passes, on your feet). Five gust strengths, ×0.6 to ×2.6 of a normal day; two passes in a
   row move up and the level is remembered. Every miss ends with one piece of advice. It opens on
   Planica, where the levels were measured; any other hill can be picked afterwards, but small hills
   hardly upset the balance and the giants are far harder.
2. **Competition vs. AI** (Phase 2): bots run the same sim with policy-driven inputs
   (never random distances); difficulty controls skill/consistency/risk.
   Implemented (M9–M10, M20): the difficulty axes are real UI choices — a **Field**
   selector (club → legend) scales the measured bot σ ladder, world-cup being the
   identity default; an **Assist** selector drives the sim's own disturbance/damping
   help, honestly labeled and excluded from the PB board (ADR-0007).
3. **Replays** (Phase 3), **Extreme Mode** and **Sandbox** (Phase 3): Extreme = curated
   fictional-hill challenges; Sandbox = free parameter playground, records quarantined.
   Implemented (M27): **Extreme Challenge** flies the flying-hill ladder (Kulm →
   Planica → Vikersund → The Abyss) where the bar on each hill is the best jump of the
   deterministic legend field — real physics, named rival, no invented numbers; the
   challenge demands distance _and_ telemark. **Sandbox** exposes labeled physics knobs
   (gravity ×, air density ×, mass, headwind bias) fed through SimConfig — never silent
   edits of calibrated constants — with presets from Moon g to Tailwind 12. Both modes
   are record-quarantined on the ADR-0007 pattern: jumps stay in the archive as tagged
   history, never medals/PBs; sandbox replay hashes carry the physics tag so a sandbox
   file can never masquerade as a standard-config jump.
4. **Multiplayer** (Phase 4): rooms/lobbies, authoritative server re-sim, spectating,
   leaderboards. Shipped (M29–M33): lobby, rounds, turn rotation, replay-document
   submissions, server-recomputed FIS standings, full re-sim validation with
   MEASURED tolerances — the server re-runs every submitted replay's command stream
   through the production physics, and its landing verdict is authoritative (honest
   about borderline calls; roadmap M31 note) — seat-based reconnects: pilots play
   under a session-stable seat, so a dropped connection keeps the board, the match
   moves past absent turns, and the rejoin reclaims the exact seat (roadmap M32
   note) — and live 3-D spectating: the current jumper streams millimetre-quantised
   sim-state frames through the server, and waiting pilots and spectators follow the
   flight rendered through the same scene path as a local jump (roadmap M33 note)
   — and persistent history: hill records and finished matches stored in SQLite
   (Node's built-in driver) by the server, surviving restarts including crashes,
   browsable from the Multiplayer panel (roadmap M34 note).
   Hosting prep follows. The wire format is the archive format:
   a submitted jump _is_ an `esj-replay-v1` file (ADR-0014).
5. **Tournaments & Career** (Phase 5): multi-round events, Four-Hills-style formats,
   season progression driven by genuine skill + training minigame-free progression
   (unlock hills/competitions via results, not XP inflation).

   Phase 14 shows an event as television does. The rivals before the player jump one after the other in
   start order, then the player, then the player's takeoff and landing in slow motion, then the rest.
   A rival's jump on screen is the very jump on the board, flown again from the same seeds. The board
   lists only what has been on the air and, once the player has jumped, opens at their row. Space goes on to the next jump, `R` straight to the player's
   turn; the menu can cut the show down to the important jumps or switch it off. A bright line on the
   slope marks the distance that takes the lead: the leader's points, a clean landing with marks of 18
   and the wind of the moment.
   Evening events are jumped under floodlights (Phase 15): real spotlights from the cameras' side, so
   the jumper is never a silhouette, with masts on both sides of the hill. Night can also be picked
   as weather anywhere. It changes the picture only, never the physics.
   The **World Cup season** visits all twenty real hills once, in the order of a usual winter rather than
   of one particular year. Fifty men or forty women start, thirty jump a second round, the start order
   is the standing in reverse, places 1–30 earn 100, 80, 60 … 1 points. The Four Hills are ranked on
   their own by the points of the jumps. The season is stored after every event and belongs to the
   athlete it was begun with.

## 7. Scoring (Phase 2+, configurable rulesets)

- `ruleset-fis-v1`: distance points around K-point, 5-judge style scoring (sim-derived:
  posture smoothness, stability, V-configuration, landing), telemark bonus/penalty, wind
  and gate compensation — following published FIS ICR structure (research before lock-in;
  values versioned).
- `ruleset-simple-v1`: distance + landing quality; for arcade/extreme/sandbox.

## 8. Progression & meta

Local player profile (no accounts): personal bests per hill, longest jump/successful
flight, max speed, flight time, landing success/crash rates, competition history, career
stats later. Post-jump analysis: distance-vs-ideal chart, takeoff quality, biggest
aero-efficiency loss moments — "why did this jump work?" is a first-class UI feature.

## 9. UI / identity

- Feel: alpine sports broadcast, not a dashboard. Bright snow + deep night-blue, accent
  electric blue; condensed display type for distances (big numbers), generous whitespace,
  minimal chrome during flight.
- HUD during flight: speed, estimated distance, wind arrow; steering feedback is the
  **in-world corridor ribbon** (translucent band + racing line, M17; it breathes
  brighter while the attitude rides in-band, M18) plus the α gauge (needle, rising
  band, stall-edge marker, wobble column) in keyboard/overlay mode;
  fade-out for immersion on higher difficulties.
- Phase 7 HUD (critical review H1–H5): the default **clean** HUD folds every setting into
  a menu drawer (`☰ Menu`, `Esc`) that opens on the start bar and folds away when the
  run starts — the collapsed drawer keeps the hill chip, PB and the honesty labels; the
  flight view shows only projection, wind, α gauge (own right-centre anchor), speed and
  the per-frame cue; boards (ghost, meet, tournament, career, sandbox) return when the
  run is over; the result is a lower-third band (distance, outcome, points, judges,
  one action row: again · replay · race this jump) that keeps the jumper in view; the
  camera/fps debug line shows only with `O` or briefly after a camera switch. Shared
  `.btn`/`kbd` styles replace the native buttons. The pre-Phase-7 dense layout stays
  available as HUD **full** (Advanced graphics).
- Menus: main → mode → hill picker (the hill list is the progression ladder, visualized
  as an elevation of hill sizes).
- Screens: main menu, mode select, hill select, settings (graphics quality tiers, audio,
  controls, assists), results/standings, replay theater, stats, career (later).
  Implemented (M21): the **record book** (`P`) — hill medals per physics profile with
  honesty tags, headline realistic stats, and a recent-jumps ledger; menus land with
  the replay theater.
  Implemented (M24): the **replay theater** (`T`) — the last jump plays back through
  the codec's snapshots (never a re-simulation): scrub timeline with event marks,
  slow-mo ladder, frame-step, trajectory polyline, and `.esjreplay` save/load that
  runs the same strict decoder validation as CI.
  Implemented (M41): **advanced graphics options** — the three quality tiers stay
  presets, and the "Advanced graphics" disclosure overrides single features:
  shadows on/off, render scale (0.5–2× pixel-ratio cap), world dressing density
  (sparse/off) and snowfall suppression. Overrides persist, follow the tier when
  set to auto, and whenever any of them deviates the panel says so with a visible
  "custom" chip — the tier label never poses as the whole truth. Presentation
  only: nothing here reaches physics, scoring or records.

Implemented (M19): the venue itself carries the identity — every hill is dressed
deterministically (seeded per hill id) with a conifer forest, grandstands with crowds,
floodlight towers and cycling trackside banners along the landing hill (all instanced, a
handful of draw calls; density follows the graphics tier, layout never changes). Gradient
sky dome, ACES filmic tone mapping and seeded snow drift banding set the light; the
banners double as a speed cue. The crowd is visual for now — the procedural crowd audio
swell (M15) will grow with stand size.

Implemented (M26): **weather & time-of-day** — six presentation-only conditions
(clear noon, morning, overcast, dusk, floodlit night, snowfall) stage the sky
gradient, sun position, hemisphere light, fog reach and tone-mapping exposure per
hill; snowfall adds seeded, camera-following instanced flakes. It never touches
the simulation (wind stays the sim's own input), so replays and records are
condition-independent. The HUD Weather select pins a condition (persisted);
`auto` resolves deterministically from hill identity, so each hill keeps its look
— no wall clock anywhere in staging.

**Language (Phase 10, ADR-0018):** English or Czech, switched beside the hill size in the menu and
remembered. A Czech or Slovak browser starts in Czech.

Phase 11: **My jumper.** A menu section dresses the player's jumper: name, nation, suit cut and two
colours, helmet, goggles, gloves, boots, skis, skin, hair and height. The jumper stands on a turntable
in the run-out meanwhile, and nothing covers them. Stored in the browser. Every result table calls the
player by the name of the jumper, or YOU while there is none. Spectators are people with clothes, flags
and moods; how many jump up, and how high, follows how good the landing was.

Phase 13: the same section chooses **who to jump as**: the own jumper or one of ninety athletes of an
invented World Cup field. Four traits (takeoff, flight, stability, landing) run from −2 to +2 and
always add up to zero (ADR-0020); the own jumper starts at zero and may shift points.

## 10. Cameras

Side, rear-chase, cockpit/first-person, front-tracking, TV broadcast (auto-pans, distance
marks), cinematic (auto-directed with slow-mo on takeoff/landing), free, static overview.
All read-only w.r.t. physics; smooth critically-damped transitions; configurable default.

Implemented (M12): side pan, chase, cockpit, TV broadcast (long-lens crane tracking the
flight), fan POV (below the hill, looking up the slope), static overview (establishing
shot). Rigs are pure functions of sim state + hill geometry, scaled by hill size; keys
1–6 select, C cycles. Cinematic auto-direction and free cam land with the replay theater.
Since M19 the fan POV banks out through the grandstand corridor — its floor rides above
the crowd decks, and the environment planner keeps every stand clear of the rig lane
(unit-tested).

Phase 7 (critical review L4): the default rig became **Side follow** — the trackside
dolly pulled in from ~45 m (fov 34, the jumper a 6 % blob) to ~19 m × √(hill scale) (fov
40), slightly behind and above and aimed a little ahead; chase rides 7 m behind instead
of 9–10 m × scale; the TV crane sits lower and closer. Every third-person rig clamps to
≥ 2.5 m above the venue terrain, and the forest keeps out of the +z camera lane
(unit-tested on every curated hill, including jumper-in-frame checks for side/chase).
The chosen rig persists.

Phase 7 WP8: tracking rigs (side, chase, cockpit, TV) are carried with the jumper before
damping, so the damping only softens re-framing — plain exponential smoothing trailed the
athlete by v/k (≈ 8 m at flight speed) and pushed them under the result band. Side follow
drops its look toward the slope with the height above it (the hill under a high flyer
stays in frame); chase keeps the athlete around the middle of the frame and settles lower
after touchdown; chase/cockpit use the track tangent on the surface. Unit tests pin the
athlete's head/feet screen position per rig and phase (above the result band, clear of the
projection chip) on proto, Oberstdorf and Planica.

Phase 12: choosing a real hill starts a 6 s opening flight, from the run-out looking up at the hill
and the landmark above it, past the side of the hill and in behind the start bar. The start card
shrinks to the name and the start button meanwhile. Pushing off ends it at once; systems that ask for
reduced motion skip it.

## 11. Audio direction (Phase 3)

Procedural WebAudio: wind noise driven by airspeed, inrun carving filtered by speed,
takeoff whoosh, landing impact + crowd reaction scaled by crowd size. CC0 samples where
procedural is insufficient (all tracked in ATTRIBUTIONS.md).

Implemented (M15, audited + extended M28): every layer is a _reading_ of sim state — ski
rumble follows inrun speed, the flight wind bed carries speed/wobble/proximity, the gate
cue gives the timing game a rhythm, impacts and cheers scale with quality. The audit added
the missing condition voices: an ambient wind bed hisses on-surface when the hill's wind
blows, snowfall muffles the air (wet flakes absorb treble — real acoustics), the takeoff
got its designed whoosh over the thump, and crowd swell/cheer carry a venue-size weight.
Honest limitation on record: the M19 planner builds near-equal crowd counts per graphics
tier (measured 1560–1800 instances), so crowd-size scaling is deliberately subtle rather
than fabricated; stand geometry scaling lands with crowd-size variety later. No samples
were needed — the CC0 path stayed unused (licensing non-issue). `audioState()` on the dev
handle exposes the live graph; the E2E asserts layers spin up from real sim state.

Implemented (Phase 17): **people one can hear**. A crowd baked from CC0 recordings murmurs before the
jump, claps the player down in a competition, carries the flight with a rising call that grows
towards the K-point, and takes the landing the way the picture does (`crowdCheer`): a gasp for a
fall, polite applause for a short jump, a roar with horns and cowbells for a long one, louder still
for the lead and for a jumper of the home country. It is close at the run-out and distant at the
start. The **stadium announcer** calls number, name and country before a jump in a competition and
distance, points and place after it. The voice is one installed on the player's own device; voices
that work through a server are never used, and without one the announcer is silent. Speech cannot
be routed through the game's mix, so it stays clean: a chime comes before it and the crowd steps
back under it. Volume, crowd and announcer have their own sliders. Penguins and astronauts keep the
synthesized swells.

## 12. Accessibility & platforms

Target desktop browsers (evergreen two versions). Remappable keys, colorblind-safe UI,
subtitles for crowd cues, difficulty spread as a feature. Mobile/tablet deferred; will not
compromise desktop design. Audited (M43): touch playability is currently FAIL — the jump
loop is keyboard-only and phone layouts strand controls offscreen — while tablet portrait
HUD is finger-reachable and the flight-pointer gesture steal is one CSS declaration from
release (`touch-action`, measured); a touch scheme is a scope decision, not a defect fix.
Implemented (2026-12-21): honest desktop-only stance — touch-primary devices see a
keyboard-required notice (dismissable, desktop never sees it), the settings panel is
capped to the viewport and scrolls instead of stranding controls on phones or short
windows, and the scene canvas captures touch gestures (`touch-action: none`) so pointer
flight modes receive real touch streams. Touch PLAY is still not supported and does not
promise to be.
Implemented (M42): **remappable keys** — all bindings live in `game/bindings.ts` as data
(defaults identical to the historical scheme); the HUD Controls panel rebinds by
click-then-press, refuses conflicts verbatim instead of stealing keys, keeps Tab/Escape
and browser shortcuts reserved, persists deviations-only and junk-tolerantly, and the
help footer renders from the live map. Implemented (M42): **keyboard-operable HUD** —
focused controls own their activation keys (Space activates buttons, arrows operate
selects and sliders — sliders were previously unreachable by keyboard), Escape returns
focus to the game, clicking a control never strands game keys, and all controls carry
visible `:focus-visible` rings. Implemented (M42): **screen-reader-usable HUD** — every
visible control exposes an accessible name (audited in E2E against the live DOM) and
the landing outcome announces through a `role=status` region. Implemented (M42):
**colorblind-safe palette, measured** — contrast ratios are computed against the real
CSS in unit tests (WCAG AA for all text tokens, worst case = panel over the brightest
scene pixel), and the semantic good/warn pair stays luminance-distinguishable under
protanopia/deuteranopia/tritanopia simulation. Implemented (Phase 15): **game controllers** in
the browser's standard layout. The bottom button goes, jumps, lands and activates; the stick
leans the body smoothly, up being the same as `↑`; the right button restarts, the left one
changes the camera, the top one opens the replay; the menu button opens the menu and the cross
moves through whatever controls are on screen. Every hint names the buttons of the controller in
hand and returns to keys with the first key press. Open: crowd-cue subtitles and theater
transport keys (still fixed).

## 13. Hill content strategy

See `docs/hills/hill-catalog.md`. Real hills reproduced with verified/approximated
provenance flags; fictional hills (Rookie Valley HS20 → The Abyss HS5000) designed through
the same parametric system, each with flavor, challenge goals and honest physics-feasibility
notes.

Phase 8 groups the hill menu into Training, Real hills, Fictional places (✦) and Giants (✦).
Fictional places carry a `theme` (palette, sky, set pieces, other plants and spectators), a
badge, an accent colour and a one-line `tagline` on the start card, and state any physics
deviation. Their records stand on their own boards; neither they nor the giants count for the
record book's headline or the career. The giants are not offered in multiplayer rooms because
minutes of unstable flight cannot be re-simulated reliably (ADR-0017).

Phase 12 puts the real hills into their real land (ADR-0019): mountains, woods, lakes and towns out to
22 km, the landmark of the place where it really stands, an inrun carried the way the real one is,
the neighbouring jumps and the chairlift.

## 14. Open decisions

| Decision                        | Status                                      |
| ------------------------------- | ------------------------------------------- |
| Project license / open-sourcing | **decided** — MIT, public repo (2026-12-21) |
| i18n languages beyond English   | Czech (ADR-0018)                            |
| Monetization                    | none                                        |
| User accounts                   | none (local profiles)                       |
| Hosting/deployment              | self-hosting prepared, nothing deployed     |
| Naming of fictional hills       | proposals in hill catalog                   |
| Character customization depth   | decided in Phases 11 and 13                 |
