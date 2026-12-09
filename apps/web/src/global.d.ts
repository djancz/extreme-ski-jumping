import type { E2eProbe } from './game/engine.ts';
import type { ProfileId } from '@esj/sim';
import type { TelemetryStream } from '@esj/headless';

/** Dev-only debug/E2E handle installed by GameEngine.start() in DEV builds. */
export interface EsjDebug {
  /** Live simulation reference (dev debugging; privates visible only from JS). */
  sim: unknown;
  /** GameScene reference for scene-graph debugging (dev only). */
  scene: unknown;
  probe(): E2eProbe;
  restart(): void;
  setProfile(id: ProfileId): void;
  setHill(id: string): void;
  telemetryStream(): TelemetryStream;
  queueTakeoffAt(targetTrackS: number): void;
  /** M17: switch flight steering ('keyboard' | 'follow' | 'drag'). */
  setFlightControl(mode: string): void;
  /** M20: rival field tier ('club' | 'continental' | 'world-cup' | 'legend'). */
  setDifficulty(tier: string): void;
  /** M20: player assist level ('off' | 'standard' | 'beginner'). */
  setAssist(level: string): void;
  /** M20: deterministic rival field for the live hill + jumpIndex at a tier. */
  field(tier: string): { name: string; distanceM: number; points: number }[];
  /** M23: canonical `esj-replay-v1` JSON of the last finished jump. */
  exportReplay(): string | null;
  /** M23: encode→decode→re-encode self-check of the last recorded jump. */
  replayProbe(): {
    bytes: number;
    ticks: number;
    commands: number;
    snapshots: number;
    distanceM: number;
    outcome: string;
    roundTripStable: boolean;
  } | null;
}

declare global {
  interface Window {
    __esj?: EsjDebug;
  }
}

export {};
