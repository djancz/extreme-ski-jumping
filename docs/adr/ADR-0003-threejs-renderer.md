# ADR-0003: Three.js as the renderer

- Status: accepted
- Date: 2026-12-07

## Context

We need attractive 60 FPS 3D graphics in browsers, working on integrated GPUs. Candidates:
Three.js, Babylon.js, PlayCanvas, raw WebGPU.

## Decision

Three.js (current stable, WebGL2 baseline) as the rendering layer, fully encapsulated in
`apps/web/src/scene/`. The simulation never imports Three.js; scene code consumes
simulation snapshots. We adopt no engine framework — cameras, animation and scene
management are our own thin layers on top of the renderer.

## Consequences

- Lowest CPU overhead of the surveyed engines in current benchmarks (r186 vs Babylon 9.29
  draw-call costs); huge ecosystem; easy WebGPU migration path later (`three/webgpu`).
- We build bespoke systems (character posing, cameras, particles) ourselves — acceptable
  because they are game-specific anyway.
- Isolation rule keeps a future renderer swap a contained refactor.

## Alternatives rejected

Babylon.js (heavier engine baseline, opinionated framework), PlayCanvas (engine+cloud
bias), raw WebGPU (multiplies effort, delays playable milestones).
