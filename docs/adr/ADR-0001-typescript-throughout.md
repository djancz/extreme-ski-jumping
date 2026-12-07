# ADR-0001: TypeScript throughout, strict mode

- Status: accepted
- Date: 2026-12-07

## Context

The simulation must be shared verbatim between browser, tests, headless tooling and the
future authoritative multiplayer server. We need one language with real types to keep the
sim/server code contracts honest.

## Decision

TypeScript everywhere (client, packages, server, tooling) with `strict`,
`noUncheckedIndexedAccess`, `verbatimModuleSyntax` and `erasableSyntaxOnly` enabled.
ESM only. Relative imports carry explicit `.ts` extensions and packages export TypeScript
source directly (no per-package build step) so Vitest, Vite and Node's native TS execution
all consume the same files.

## Consequences

- Zero build-step drift between what tests run and what ships.
- `erasableSyntaxOnly` forbids enums/parameter properties, keeping files runnable by
  Node's type-stripping — a small ergonomic cost we accept.
- No `.d.ts` maintenance. Version pinning of tooling is on us.
