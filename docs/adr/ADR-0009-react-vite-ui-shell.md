# ADR-0009: React 19 + Vite UI shell, hand-rolled CSS tokens

- Status: accepted
- Date: 2026-12-07

## Context

The game needs a polished menu/HUD/replay UI layer that must never block the render loop
and must not look like a generic admin dashboard (spec §14). The 3D view is canvas-owned.

## Decision

React 19 renders only the UI shell (menus, hill picker, HUD readouts, results, settings).
Vite is the dev server/bundler. Styling is hand-written CSS with ESJ design tokens
(no Tailwind — template-driven looks fight our identity goal; no component library).
HUD-critical values are pushed from the sim snapshot at tick rate, not polled.

## Consequences

- UI iteration speed without coupling to the renderer; React's re-render cost is isolated
  to DOM chrome — never per-frame canvas work (HUD numbers may use direct DOM writes
  later if profiling demands it).
- We own design tokens and accessibility work ourselves (tracked Phase 6).

## Alternatives rejected

Svelte (fine but less ecosystem leverage for HUD tooling), Vue, solid (no decisive win),
frameworkless DOM (slower iteration on menu-heavy content).
