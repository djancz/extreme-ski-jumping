# ADR-0016: Ghost opponents ride recorded flights; sharing stays file-based

- Status: accepted (reversible).
- Date: 2026-12-17

## Context

Phase 6 (roadmap): "replay sharing + ghost opponents — replay files as
shareable artifacts and flying ghost counterparts (reusing theater/spectate
render paths)." The assets already exist: `esj-replay-v1` documents with
tick-stamped snapshots and a browser-independent interpolating reader
(ADR-0006), the Replay Theater (M24, recorded states drive the live scene
path), and the live-spectate remote avatar path (M33). Sharing today is a
manual `.esjreplay` save/open round trip. What a ghost must NOT be is a
gameplay input: the ranking doctrine (assists tagged, extreme/sandbox
quarantined, server re-sims every claimed jump) leaves no room for anything
that can touch a scored flight.

## Decision

1. **A ghost is presentation-only.** `apps/web/src/game/ghost.ts` is pure
   playback logic over a decoded replay: it reads recorded snapshots and the
   existing `stateAtTick` interpolation — it never feeds the simulation. The
   scene grows a second `JumperRig` in translucent cyan (no shadows) driven
   by that view, plus its own flight-path line; the camera keeps following
   the live jumper.
2. **Sync on the takeoff tick.** The ghost is armed at the live jumper's
   takeoff (tick-resolved), and the recorded flight plays from ITS takeoff
   one-for-one on the same 240 Hz clock. Inruns differ between pilots and
   tuning modes; the moment both jumpers leave the table is the only
   comparison that means something. Past the recording's tail the phantom
   holds its final pose — it never extrapolates physics we are not
   simulating. A signed distance delta (my landed distance minus the ghost's
   recorded distance) is shown after landing.
3. **Structural eligibility gates.** Ghosts fly in Quick, Training, Extreme
   and Sandbox only — the ranking modes (meet/comp/tournament/career) and
   live multiplayer rooms refuse them outright, and switching into those
   modes drops any armed ghost. Same-hill and same-tick-rate are hard
   preconditions (recorded coordinates ARE hill geometry); rejections are
   honest messages, never silent no-ops. Jump quality against a ghost is
   unchanged: physics, scoring, records and PB eligibility never see it —
   the HUD just says so visibly while one is armed.
4. **Sharing stays file-based.** `.esjreplay` files remain the only ghost transport:
   save/open (M24) plus a new window-wide drag & drop that stages the file on the theater,
   whose controls gained a "fly against" action. Server-side replay storage or share links
   would need hosted infrastructure, so they are not built. Generated (M39) hills ride
   along for free: `proc:<seed>` ids are self-contained, and a generated hill's ghost
   inherits the sandbox-only gate.

## Consequences

- No replay-format or wire-format change; ghost playback reuses the exact
  documented interpolation the theater trusts, so ghosts are frame-identical
  across browsers just like replays.
- Ghost state lives in the engine's view/probe (`ghost` fields) and is
  session-only — nothing about ghosts persists into archives, boards or
  submissions; the local record archive stays honest automatically.
- The transport boundary is explicit: shareable links or replay hosting would be a
  server-infrastructure decision, not an extension of this ADR.
