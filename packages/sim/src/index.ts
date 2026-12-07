/**
 * @esj/sim — the core physics simulation.
 *
 * Rules for anything living here (see docs/architecture.md):
 *  - Pure TypeScript: no DOM, no rendering, no Date.now(), no Math.random().
 *  - Fixed timestep, seeded randomness, deterministic state transitions.
 *  - Must run identically in the browser worker, Vitest and Node (headless CLI).
 *
 * Full simulation implemented in Milestone 3 (physics core). See docs/roadmap.md.
 */
export const SIM_PACKAGE_VERSION = '0.0.1';
