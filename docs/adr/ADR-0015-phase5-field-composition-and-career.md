# ADR-0015: Phase-5 field composition and career persistence

- Status: accepted (2026-12-10), field and names extended by ADR-0020: AI-jumper fields with ghost seasoning, local career
  profile with server-side MP records, engine-first build order.
- Date: 2026-12-10

## Context

Phase 5 scope (roadmap): a tournament engine (multi-round/multi-hill,
qualification/elimination, standings, Four-Hills-style formats), a career mode
(profiles, unlocks by genuine results, seasonal rankings, achievements, rivalries),
and persistence v2 — exit: a playable multi-weekend career arc with E2E-verified
tournament standings.

Three fundamental questions hide inside that wording: who fills a competition field when
only one human is playing, where a career profile lives, and what gets built first.

Assets the earlier phases already provide:

- `@esj/headless` `KEYBOARD_HUMAN`: a deterministic, skill-tiered keyboard-pilot
  model (release σ tiers with measured distance/outcome distributions, physics.md
  §anchors) — built as the honest automated pilot for the Phase-1 tuning gates and
  proven to reproduce human failure shapes (late releases, missed telemarks, falls).
- The M34 server ledger: every MP jump is stored with server-computed FIS points
  and lives in SQLite — a verified corpus of real flights, replayable through the
  browser's proven playback path (ADR-0006/M25).
- The full competitive spine: rooms/matches (ADR-0014), re-sim validation (M31),
  persistence (M34).

## Options considered

**Field composition**

- **A. Sim-driven AI jumpers (chosen).** Opponents are `KEYBOARD_HUMAN` runs on the
  same `@esj/sim`, scored by the same `@esj/scoring`. Deterministic and
  re-verifiable headless; playable offline; "genuine results" stays honest because
  an AI jump is a real simulated jump, not a random number generator. Cost: AI
  quality is tuning work — but the tier distributions are already measured.
- **B. Ghost fields from the ledger (chosen as seasoning).** Compete against stored
  verified jumps. Maximum honesty (no invented opponents at all), but cold-start
  fields are thin and solo play would depend on other humans having jumped first.
- **C. Online-only lobbies.** Rejected as the foundation: needs a hosted server and room
  persistence; kept as a later layer over the same tournament engine.

**Career persistence**

- **Local profile + server MP records (chosen).** Solo play is deterministic on your own
  machine, so the career profile lives in browser `localStorage` (private by default, zero
  infrastructure, honest for a single-player story). Authoritative multiplayer history
  stays in the server's SQLite store (M34) where it is already re-sim-verified. No
  accounts anywhere — ADR-0014's stance stands.
- Everything server-side: profiles follow the hosting machine and force identity
  handling even solo. Rejected for now; revisitable if hosting ever ships.

**Build order**

- **Engine first (chosen):** one complete tournament format proves standings,
  multi-hill flow and the AI field before career cosmetics hang off it. Career-first
  was rejected because a career without real competitions would fake the thing the
  phase is about.

## Decision

1. **M36 — tournament engine v1:** one full Four-Hills-style format — several hills,
   aggregate standings, a qualification cut, an AI field (skill tiers) with the
   human's turns interleaved. Standings verified by E2E. AI field members are
   labelled as AI wherever they are presented.
2. **M37 — career v1:** local profile (`localStorage`), unlocks by genuine results
   only (competitive profile — the ADR-0007 quarantine pattern applies), and a
   multi-weekend season arc composed of M36 tournaments.
3. **M38 — seasoning:** seasonal rankings, achievements, rivalries, and ghost fields
   assembled from the M34 ledger, mixed into M36/M37 fields.

## Consequences

- AI opponents run through the identical sim → score → standings pipeline as human
  jumps; any standing a tournament produces is re-computable headless, so E2E can
  pin tournament standings the way M30/M31 pinned single jumps.
- `KEYBOARD_HUMAN` graduates from tuning tool to gameplay content: tier tuning
  becomes a first-class, documented gameplay surface (physics.md keeps provenance
  flags as usual — approximated AI skill is labelled as such, never presented as
  a real athlete).
- Two persistence stores by role: profile data (private, mutable, disposable) on
  the client; verified records (authoritative, append-only) on the server. The
  boundary is deliberate — records v2 must not move profile data server-side
  without a new decision.
- Ghost replays reuse the M25-proven playback path; no new rendering pipeline.
- Online lobbies for tournaments remain explicitly outside until a server is hosted (and
  the still-deferred room lifecycle persistence, noted since M32, is solved).
