/**
 * @esj/headless — Node-run tooling around the simulation:
 *  - jump runner with telemetry CSV export
 *  - calibration sweeps (Milestone 3)
 *  - stability fuzzing across hills
 * Run via Node's native TypeScript execution, e.g.:
 *   node packages/headless/src/cli.ts jump --hill hs100 --seed 42
 */
export const HEADLESS_PACKAGE_VERSION = '0.0.1';
export * from './runner.ts';
export * from './telemetry.ts';
export * from './generate.ts';
export * from './sport-gates.ts';
export * from './start-gates.ts';
export * from './wind-slopes.ts';
