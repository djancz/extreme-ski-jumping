# ADR-0014: Authoritative server topology for Phase 4 multiplayer

- Status: accepted (2026-12-09). Shipped so far: rooms/lobbies (M29), rounds &
  replay-document submissions with server-recomputed FIS scores (M30, LAN playtest passed
  2026-12-10), re-sim validation with measured tolerances and authoritative server
  verdicts (M31), seat-based reconnects with session tokens (M32), live spectating via a
  server-relayed pose snapshot feed (M33), and SQLite persistence of hill records + match
  history with the built-in `node:sqlite` driver (M34), and local hosting prep via Docker
  Compose — images built and smoke-tested here, nothing deployed (M35).
- Date: 2026-12-09

## Context

Phase 4 scope (roadmap): rooms/lobbies with invite links, server re-sim validation with
documented tolerances, spectator streaming of snapshot feeds, leaderboards, Docker Compose
hosting. Exit gate: two humans complete a validated 3-round competition with spectating,
including reconnects.

Assets the earlier phases already provide:

- The sim is pure and deterministic (ADR-0005) and already runs natively in Node — the
  `@esj/headless` CLI is proof; a server can re-simulate with zero new physics code.
- `esj-replay-v1` (ADR-0006) is a canonical byte format: input stream + tick snapshots +
  config hash. M25 proved in CI that decode → re-encode and playback state are bit-identical
  across V8 (Chromium) and SpiderMonkey (Firefox) — the _playback_ contract is engine-proof.
- Record honesty already quarantines non-competitive modes (ADR-0007 pattern, M27): replay
  config hashes carry sandbox/extreme tags, so a non-standard jump is self-identifying.
- `@esj/scoring` computes FIS points from sim output server-side with no browser involved.

Hard constraint from ADR-0005: we never promise bit determinism _between_ JS engines —
transcendentals may differ by ULPs across V8/Gecko. M25's bit-for-bit result holds because
playback reads quantized snapshots, not because free re-runs match. So a server that
re-simulates a submitted jump from inputs alone must compare outcomes within a
**measured, documented tolerance** — never invented, never exact-equality.

## Options considered

**A. Server-authoritative re-sim (recommended).** Clients simulate locally (feel stays
exactly as tuned in Phases 1–3). A jump is submitted as an `esj-replay-v1` document
(input stream + full config hash); the server re-runs `@esj/sim` headless to completion
and checks distance, style and outcome within tolerance. One verification per submission,
no steady-state authority needed; spectating reuses the replay pipeline. Matches the
roadmap wording and turns the existing replay format into the wire format.

**B. Deterministic lockstep P2P (WebRTC).** Every peer simulates from a shared seed +
input exchange. Cheapest infrastructure, but no trust anchor — leaderboards would be
honor-system, NAT traversal is painful, and a tampered client desyncs silently. Rejected
as the primary topology (kept as a possible future LAN/co-op experiment).

**C. Server simulates, clients render snapshots.** Maximum authority, but it puts network
latency directly into the timing-critical takeoff and flight corridor — the heart of the
game feel (ADR-0010/0012/0013) — plus continuous snapshot bandwidth and jitter handling.
Rejected on gameplay grounds: this game's core loop cannot tolerate round-trip latency
between input and consequence.

## Decision (proposed)

Option **A**, decomposed:

1. **New `apps/server` package** — Node, TypeScript strict, ESM, no framework. It may
   import `shared → hills → sim → replay/scoring` along the existing dependency direction;
   nothing ever imports the server back. The sim package receives zero changes.
2. **Transport: WebSocket (`ws`) over plain Node http** — one port for lobby and in-room
   traffic; invite link = room code. WebRTC stays a possible future media extension with
   no v1 signaling infrastructure.
3. **Protocol v1, versioned.** JSON messages mirroring the replay vocabulary:
   `join / lobby / round-start / input / submit`. Inputs are batched on the existing
   240 Hz command-tick grid and recorded as the replay's `CommandRun`; `submit` carries
   exactly an `esj-replay-v1` document. Wire format = archive format = the bytes M25
   already pins in CI.
4. **Validation with measured tolerance.** The server re-runs the sim from submitted
   inputs + config and compares final distance/style/outcome. The tolerance is set by a
   new headless harness that re-sims browser-recorded jumps on Node across hills and
   weather (observed drift ≪ tolerance ≪ any deliberate tampering), documented like the
   physics calibration targets, with a CI gate that fails if observed drift exceeds it.
5. **Honesty rules carry server-side.** Leaderboards accept only competition-mode,
   standard-config hashes; extreme/sandbox-tagged jumps are quarantined exactly like the
   client's record book. The effective ruleset version is part of the room's config hash.
6. **Spectating = live replay.** The submitting client's input stream is forwarded as it
   is produced; spectator clients simulate locally and catch up on snapshot keyframes —
   the exact playback path proven engine-proof in M25. No bespoke render pipeline on the
   server.
7. **Persistence v1: SQLite (`better-sqlite3`)** behind a small repository interface — one
   file in a Compose volume; schema stays minimal (room log, leaderboard entries with
   replay hash + mode tags) so Phase 5's persistence v2 migrates deliberately. _Open
   sub-decision: Postgres instead — easy to swap at the repository boundary._
8. **Docker Compose** (game + server) is _prepared_ but nothing is deployed.

## Consequences

- The replay format becomes the multiplayer wire contract; its canonical byte stability
  is now load-bearing, and the M25 fixture suite extends to server decode/re-encode
  round-trips.
- Re-sim cost is one headless run per submitted jump (expected well under a second for a
  ~10 s jump at 240 Hz — measured, not assumed, during implementation); hobby-scale room
  throughput is fine.
- Latency cannot corrupt gameplay: only submission ordering is time-sensitive; inputs are
  tick-quantized rather than arrival-paced, so jitter changes storage order, not physics.
- New dependencies to declare with trade-offs in their commits (AGENTS.md): `ws`
  (minimal WebSocket) and `better-sqlite3` (native module — prebuilt binaries, but a
  compile fallback; this is the main cost). No game/engine frameworks.
- The first implementation milestone (M29) starts after the Phase 3 playtest.
