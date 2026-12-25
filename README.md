# Extreme Ski Jumping (ESJ)

**Master the flight. Survive the landing.**

A modern, browser-based 3D ski jumping game combining research-grounded flight physics,
competitive multiplayer and deliberately absurd extreme hills — from a 20-meter rookie
training slope to a 5-kilometer leap into the abyss.

> **Status: playable, Phases 7–21 done (2026-12-24)** — calibrated single-player jumping,
> a World Cup season, team events and championships shown as a broadcast with a crowd one can
> hear, a start gate to gamble with, a daily challenge for friends, replays and ghosts, and an
> authoritative multiplayer server. The real hills stand in their real land. Keyboard, mouse,
> game controller, phone or tablet; English and Czech. See
> [docs/roadmap.md](docs/roadmap.md) for milestone history.
>
> Hill names and FIS-style scoring are factual references only; this project is not
> affiliated with or endorsed by FIS, any venue or any athlete. The names in the field are
> altered (ADR-0020).

## Quick start

Prerequisites: Node.js ≥ 23.6 (native TypeScript execution) and pnpm via [corepack](https://pnpm.io):

```bash
corepack enable            # makes the pinned pnpm version available
pnpm install
pnpm dev                   # game client → http://localhost:5173
```

**Controls (one button):** `SPACE` = go from the start bar · jump at the blue gate (follow
the timing bar) · telemark on the LAND cue · jump again · `↑ ↓` trim the skis in flight ·
`R` restart · `C`/`1`–`6` camera · `Esc` menu · `O` debug overlay. The inrun crouch and
the V open automatically. A game controller works too (`A` = `SPACE`, stick = `↑ ↓`, menu
button = `Esc`), and so do fingers (drag to balance, tap to jump, a button for the
telemark). `←`/`→` on the start bar pick a lower gate. The classic hold-and-release takeoff, manual V and direct
pitch keys are options under Controls. Hill, mode and physics profile live in the menu.

## Everyday commands

| Command                               | Purpose                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------ |
| `pnpm dev`                            | Run the game client (Vite dev server, localhost only)                    |
| `pnpm dev:lan`                        | Same, exposed on the LAN — open `http://<this-machine-ip>:5173` remotely |
| `pnpm test`                           | Run all unit/simulation tests (Vitest)                                   |
| `pnpm test:e2e`                       | Playwright E2E in headless Chromium (`playwright install chromium` once) |
| `pnpm typecheck`                      | TypeScript strict check across all packages                              |
| `pnpm lint`                           | ESLint                                                                   |
| `pnpm format` / `pnpm format:check`   | Prettier                                                                 |
| `pnpm verify`                         | typecheck + lint + format check + tests (run before committing)          |
| `node packages/headless/src/cli.ts …` | Headless jump runs (see Milestone 3 deliverables)                        |

## Repository layout

```
apps/
  web/                Game client: React UI shell + Three.js renderer + input + cameras
packages/
  sim/                Core physics simulation — deterministic, headless, zero rendering deps
  hills/              Parametric hill definitions, geometry queries, hill catalog
  athletes/           Jumpers as data: looks and team kits
  scoring/            Versioned competition rulesets (FIS-style + simplified)
  replay/             Hybrid replay codec: input stream + periodic state snapshots
  shared/             Deterministic PRNG/noise, math, physical constants
  headless/           Node CLI: jump runs, calibration sweeps, stability fuzzing
docs/
  game-design.md      Game Design Document (GDD)
  architecture.md     System architecture and package contracts
  physics.md          Physics model, parameters and calibration targets
  roadmap.md          Phased roadmap with measurable acceptance criteria
  hills/hill-catalog.md  Hill specs with provenance flags (verified vs approximated)
  adr/                Architecture Decision Records
  ATTRIBUTIONS.md     Third-party asset provenance and licenses
```

## Project ground rules

- The simulation package never touches the DOM, `Math.random()` or `Date.now()` — it must
  run identically in the browser, in tests and on a future authoritative server.
- Hills are data, not code. New hills never require new simulation logic.
- Replays record recorded state — playback never re-derives a jump by hoping floats match
  across browsers.
- No copyrighted assets. Everything is procedural, CC0 or open data with its
  source named (see ATTRIBUTIONS.md; the terrain files have a licence of their own).

## License

[MIT](LICENSE).
