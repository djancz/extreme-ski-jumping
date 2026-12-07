# ADR-0004: pnpm workspace monorepo with source-exported packages

- Status: accepted
- Date: 2026-12-07

## Context

The multiplayer server must reuse the exact simulation, hill, scoring and replay code the
browser runs. A single repository with enforced dependency direction is the cheapest way
to guarantee that.

## Decision

pnpm workspaces (`apps/*`, `packages/*`) with Node ≥ 23.6. Packages export TypeScript
source via `exports: "./src/index.ts"`; verification is `typecheck + lint + format + test`
(`pnpm verify`). Tooling (TypeScript 6.x — pinned below typescript-eslint's supported
range — ESLint 10 + typescript-eslint, Prettier, Vitest) lives at the workspace root.
No Turborepo/Nx until build times demand it (there is effectively no build step today).

## Consequences

- Server/client code sharing is a one-line dependency, keeping authoritative validation
  truthful by construction.
- pnpm's build-script approval gate is explicit (`allowBuilds` in pnpm-workspace.yaml) —
  a supply-chain feature we keep enabled.
- Source-exported packages mean consumers must transpile (Vite/Vitest/Node do; plain
  Node-ESM consumers use the native type-stripping, hence `erasableSyntaxOnly`).

## Alternatives rejected

Separate repos (version-skew between client sim and server sim is a correctness bug we
refuse to accept), npm-published shared packages (premature API-surface freeze).
