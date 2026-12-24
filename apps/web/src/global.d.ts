import type { E2eProbe } from './game/engine.ts';
import type { MpSnapshot } from './game/net.ts';
import type { CareerState } from './game/career.ts';
import type { ProfileId } from '@esj/sim';
import type { TelemetryStream } from '@esj/headless';

/** Dev-only debug/E2E handle installed by GameEngine.start() in DEV builds. */
export interface EsjDebug {
  /** Live simulation reference (dev debugging; privates visible only from JS). */
  sim: unknown;
  /** GameScene reference for scene-graph debugging (dev only). */
  scene: unknown;
  probe(): E2eProbe;
  /** Restart and ride straight into the run (never parks on the start bar). */
  restart(): void;
  /** Phase 7: leave the start bar (no-op when not parked). */
  go(): void;
  /** Phase 7: control scheme prefs ({takeoff: 'press'|'hold', v: 'auto'|'manual',
   *  startBar: 'on'|'off'}); invalid values are ignored. Persisted. */
  setControls(patch: { takeoff?: string; v?: string; startBar?: string }): void;
  setProfile(id: ProfileId): void;
  setHill(id: string): void;
  /** M36: raw tournament cell matrix — standings must recompute from this
   *  (null outside tournament mode / before the event exists). */
  tourState(): {
    seed: number;
    phase: string;
    stageIdx: number;
    cutTo: number;
    athletes: { name: string; isPlayer: boolean }[];
    qualifiedNames: string[] | null;
    cells: ({ distanceM: number; points: number; outcome: string } | null)[][];
    revealed: boolean[][];
    bibs: number[][];
  } | null;
  /** M37: the raw stored career profile — panel numbers must recompute from
   *  exactly this (weekends booked by real event results, tagged honestly). */
  careerState(): CareerState | null;
  /** Did the last career save actually reach localStorage? */
  careerSaved(): boolean;
  /** Wipe the profile and start a fresh career (private + disposable). */
  resetCareer(): void;
  telemetryStream(): TelemetryStream;
  queueTakeoffAt(targetTrackS: number): void;
  /** M17/Phase 7: switch flight steering ('hold' | 'keyboard' | 'follow' | 'drag'). */
  setFlightControl(mode: string): void;
  /** M20: rival field tier ('club' | 'continental' | 'world-cup' | 'legend'). */
  setDifficulty(tier: string): void;
  /** M20: player assist level ('off' | 'standard' | 'beginner'). */
  setAssist(level: string): void;
  /** M26: 'auto' or a weather id; restages light/sky/fog/snow instantly. */
  setWeather(v: string): void;
  /** M41: quality tier ('low' | 'medium' | 'high'), validated like the HUD select. */
  setQuality(tier: string): void;
  /** M41: one granular graphics override; invalid key/value is refused. */
  setGraphicsTweak(key: string, value: string): void;
  /** M42: re-point one control; returns the refusal reason (conflict or
   *  reserved key) verbatim, or null when the binding was accepted. */
  setBinding(action: string, code: string): string | null;
  /** M42: restore the full default key scheme. */
  resetBindings(): void;
  /** Change the player's jumper; read them back with the preview flag. */
  setJumper(patch: Partial<import('./game/my-jumper.ts').MyJumper>): void;
  jumperState(): import('./game/my-jumper.ts').MyJumper & {
    preview: boolean;
    active: import('./game/my-jumper.ts').ActiveJumper;
    flown: import('@esj/sim').Abilities;
  };
  renameAthlete(id: string, name: string): void;
  /** The broadcast: what is on the air, and how many jumps are still unseen. */
  showState(): {
    view: import('./game/engine.ts').ShowView | null;
    due: boolean;
    unseen: number;
    leadM: number | null;
  };
  seasonState(): import('./game/season.ts').SeasonState | null;
  /** M27: switch game mode ('quick'|'meet'|'comp'|'tournament'|'training'|'extreme'|'sandbox'). */
  setMode(v: string): void;
  /** M27: patch sandbox knobs (clamped, persisted; applies on the next run). */
  setSandbox(patch: {
    gravityScale?: number;
    airDensityScale?: number;
    massKg?: number;
    headwindMs?: number;
  }): void;
  /** M28: live WebAudio graph snapshot (context state + layer gains). */
  audioState(): {
    state: string;
    muted: boolean;
    master: number;
    rumble: number;
    wind: number;
    crowd: number;
    tone: number;
    stands: { murmur: number; applause: number; out: number; ready: boolean } | null;
    volumes: { master: number; crowd: number; voice: number };
  };
  /** M44: open a frame-segment recording window (profiling harness). */
  perfReset(): void;
  /** M44: close the window — nearest-rank segment stats (ms) over retained
   *  frames, the renderer's real last-frame workload, and the per-object
   *  visible-triangle inventory in scene order. */
  perfReport(): {
    frames: number;
    segments: Record<string, { n: number; mean: number; p50: number; p95: number; max: number }>;
    renderer: {
      calls: number;
      triangles: number;
      programs: number;
      geometries: number;
      textures: number;
      shadowCasters: number;
      shadowTriangles: number;
      shadowAutoUpdate: boolean;
      shadowRedraws: number;
    };
    inventory: { name: string; tris: number; meshes: number }[];
  };
  /** M20: deterministic rival field for the live hill + jumpIndex at a tier. */
  field(tier: string): { name: string; distanceM: number; points: number }[];
  /** M29 multiplayer: lobby presence + actions through the production client. */
  mpState(): MpSnapshot;
  followState(): { name: string; key: string } | null;
  mpCreate(name?: string, rounds?: number): void;
  mpJoin(code: string, name?: string, spectate?: boolean): void;
  mpLeave(): void;
  mpReady(): void;
  mpRematch(): void;
  /** M23: canonical `esj-replay-v1` JSON of the last finished jump. */
  exportReplay(): string | null;
  lastScoreClaim(): {
    distanceM: number;
    outcome: string;
    telemarkQuality: number;
    flight: { alphaDeg: number; wobble: number; vOpen: number }[];
    avgWindMs: number;
    seed: number;
  } | null;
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
  /** M24: open/close the Replay Theater over the last jump. */
  toggleTheater(): void;
  /** M24: live playback cursor state (null when the theater is closed). */
  theaterState(): {
    playing: boolean;
    speed: number;
    tick: number;
    totalTicks: number;
    hillId: string;
    trajectoryOn: boolean;
  } | null;
  theaterSeek(tick: number): void;
  theaterStep(ticks: number): void;
  theaterSetSpeed(speed: number): void;
  /** M24: canonical esj-replay-v1 JSON of what's on stage (or the last jump). */
  theaterJson(): string | null;
  /** M24: feed saved esj-replay-v1 JSON onto the theater stage. */
  theaterLoad(json: string): void;
  /** Cross-engine equivalence: the state JSON the theater renders right now. */
  theaterFrameJson(): string | null;
  /** M40: arm the last finished jump as this session's ghost opponent. */
  ghostFromLast(): void;
  /** M40: arm a ghost from raw esj-replay-v1 JSON (production decode path). */
  ghostLoadJson(json: string): void;
  /** M40: arm the theater's staged replay as a ghost and return to a live run. */
  ghostFromTheater(): void;
  /** M40: dismiss the ghost opponent. */
  ghostClear(): void;
}

declare global {
  interface Window {
    __esj?: EsjDebug;
  }
}

export {};
