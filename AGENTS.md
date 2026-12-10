# AGENTS.md — Working on Extreme Ski Jumping

Instructions for AI coding agents (and humans) working in this repository.

## Mission

Build a genuinely playable, physically believable, visually appealing browser ski jumping
game. The working design is in `docs/game-design.md`; the current plan is
`docs/roadmap.md`. **Read docs/roadmap.md first to see which milestone is active** — do
not implement future-phase features early.

## Commands

```bash
pnpm install        # once
pnpm dev            # game client on :5173
pnpm dev:lan        # same, exposed on the LAN for testing from other devices
pnpm dev:server     # multiplayer server (ws + /healthz) on :8787 — Phase 4
pnpm verify         # typecheck + lint + format:check + test — run before every commit
pnpm test           # Vitest
pnpm test:e2e       # Playwright E2E in headless Chromium (once: pnpm exec playwright install chromium)
node packages/headless/src/cli.ts   # headless simulation CLI (Node-native TS)
docker compose build && docker compose up -d   # local hosting stack (M35): web :8080, mp :8787
                                   # — prepared for self-hosting; never deploy unprompted
```

pnpm comes from corepack (`corepack enable`). The pinned version is in package.json
`packageManager`.

## Hard invariants (violating any of these is a bug)

1. **Deterministic simulation.** `@esj/sim` (and anything feeding it) never uses
   `Math.random()`, `Date.now()`, `performance.now()` or DOM/Node APIs. All randomness goes
   through seeded `@esj/shared` RNG/noise. Time advances only via fixed `sim.step()`.
2. **Dependency direction.** `shared` → `hills` → `sim` → (`replay`, `scoring`, `net`) →
   apps. `sim` never imports anything rendering-, UI- or network-related.
3. **Hills are data.** Adding/modifying hills = editing configs in `@esj/hills`. Never
   hardcode hill-specific logic in the simulation.
4. **Numerical safety.** Simulation state must never become NaN/Inf — use
   `assertFinite` guards at state-transition boundaries so tests fail loudly.
5. **Verified vs approximated data.** Hill specs and physics parameters carry provenance
   flags (`verified` / `approximated` / `seed`). Never present an approximation as fact.

## Conventions

- TypeScript strict everywhere; ESM only; relative imports carry explicit `.ts`/`.tsx`
  extensions (required for Node-native TS execution). Only _erasable_ TS syntax (no enums,
  no parameter properties) — enforced by `erasableSyntaxOnly`.
- Packages export TypeScript source directly (`exports: "./src/index.ts"`); no build step.
- Units: SI everywhere (m, s, kg, N, degrees only at config boundaries, converted
  immediately via `degToRad`).
- Tests colocated as `*.test.ts` next to the code. New behavior lands with tests;
  physics changes must not regress calibration targets in `docs/physics.md`.
- Commits: Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`), imperative,
  English. Commit at milestone-sized, coherent chunks; keep the tree green (`pnpm verify`).
- Prettier config in repo (single quotes, width 100) — run `pnpm format` rather than
  hand-formatting.

## Decision-making

- Meaningful/reversible technical decisions: make them, record in an ADR if they are
  architectural.
- Fundamental decisions (gameplay philosophy, realism balance, monetization, accounts,
  infrastructure, deployment, scope changes): **ask the user first.**
- Settled, see docs/adr/: custom point-mass physics, Three.js, sim-leaning core + assists +
  tuning modes, procedural + CC0 assets.

## Explicitly out of bounds

- Creating remote repositories, pushing, deploying, purchasing services.
- Adding copyrighted assets or assets with unclear licensing.
- Large new dependencies without stating the trade-off in the commit message/PR note.

## Definition of done

A feature is done when: types check, lint/format pass, unit tests cover the logic, relevant
calibration/stability gates pass (`pnpm test` + headless checks where applicable), docs
updated if behavior changed — and, for gameplay features, it has actually been **played in
the browser**, not just compiled.
