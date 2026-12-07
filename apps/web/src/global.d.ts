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
}

declare global {
  interface Window {
    __esj?: EsjDebug;
  }
}

export {};
