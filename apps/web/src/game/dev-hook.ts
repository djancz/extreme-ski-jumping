import type { ProfileId } from '@esj/sim';
import { encodeReplay } from '@esj/replay';
import { decodeCareer, encodeCareer } from './career.ts';
import type { ControlPrefs } from './controls.ts';
import { isDifficultyTier } from './difficulty.ts';
import { isGameMode, TICK_HZ, type GameEngine } from './engine.ts';
import { tourMatrix } from './event-views.ts';
import { isFlightControlMode } from './flight-control.ts';
import { buildMeet } from './meet.ts';
import type { MyJumper } from './my-jumper.ts';
import { meetField } from './rivals.ts';
import type { SandboxKey } from './sandbox.ts';
import { THEATER_SPEEDS, type TheaterSpeed } from './theater.ts';

/**
 * `window.__esj` in dev builds: the game's own paths, callable from E2E tests
 * and the console. It reads private state on purpose and changes nothing by
 * itself.
 */
export function devHook(e: GameEngine): NonNullable<Window['__esj']> {
  return {
    sim: e['sim'],
    scene: e['scene'],
    probe: () => e.probe(),
    restart: () => e.restart(true),
    // Phase 7: leave the start bar / change the control scheme.
    go: () => e.go(),
    setControls: (patch: Record<string, string>) => {
      const p: Partial<ControlPrefs> = {};
      if (patch['takeoff'] === 'press' || patch['takeoff'] === 'hold') p.takeoff = patch['takeoff'];
      if (patch['v'] === 'auto' || patch['v'] === 'manual') p.v = patch['v'];
      if (patch['startBar'] === 'on' || patch['startBar'] === 'off') p.startBar = patch['startBar'];
      e.setControls(p);
    },
    setProfile: (id: ProfileId) => e.setProfile(id),
    setJumper: (patch: Partial<MyJumper>) => e.setJumper(patch),
    jumperState: () => ({
      ...e['jumper'],
      preview: e['jumperPreview'],
      active: e['active'](),
      flown: { ...e['traitsNow'] },
    }),
    showState: () => ({
      view: e.show.view(),
      due: e.show.due,
      unseen: e.show.unseen.size,
      leadM: e.show.leadM,
    }),
    seasonState: () => (e['season'] ? structuredClone(e['season']) : null),
    renameAthlete: (id: string, name: string) => e.renameAthlete(id, name),
    setHill: (id: string) => e.setHill(id),
    tourState: () => (e['tour'] ? tourMatrix(e['tour']) : null),
    // M37: the raw stored profile — panel numbers must recompute from it.
    careerState: () => decodeCareer(encodeCareer(e['career'])),
    careerSaved: () => e['careerSaved'],
    resetCareer: () => e.resetCareer(),
    telemetryStream: () => e.telemetryStream(),
    // E2E determinism aid: queue the takeoff press when the live sim state
    // predicts crossing `targetTrackS`, through the production command
    // pipeline. Software-rendered browsers cannot deliver keyboard events
    // at the ≤ 8 ms precision the timing game demands, so the automated
    // pilot schedules at tick resolution instead.
    queueTakeoffAt: (targetTrackS: number) => {
      const s = e['sim'].getState();
      if (s.phase !== 'inrun') return;
      const ahead = ((targetTrackS - s.trackS) / Math.max(1, s.speed)) * TICK_HZ;
      if (ahead > 0) {
        // Note: bypasses the replay command log (dev-only path; playback
        // reads snapshots + events, which still capture the jump fully).
        e['sim'].pushCommand(s.tick + Math.max(1, Math.round(ahead)), {
          takeoff: true,
          crouch: false,
        });
        e['takeoffPressed'] = true;
      }
    },
    // M23 replay: canonical `esj-replay-v1` JSON of the last finished
    // jump (null until one completes), plus an encode/decode self-check.
    exportReplay: () => (e['lastReplay'] ? encodeReplay(e['lastReplay']) : null),
    // M31 tolerance harness: the exact observables the last jump scored
    // with, so browser-recorded documents can be re-simmed cross-engine.
    lastScoreClaim: () => e['lastScoreClaim'],
    replayProbe: () => e['replayProbe'](),
    // M24 theater: deterministic playback control for E2E.
    toggleTheater: () => e.toggleTheater(),
    theaterState: () =>
      e['theater']
        ? {
            playing: e['theater'].playing,
            speed: e['theater'].speed,
            tick: e['theater'].currentTick,
            totalTicks: e['theater'].totalTicks,
            hillId: e['theater'].file.header.hillId,
            trajectoryOn: e['theaterTrajectory'],
          }
        : null,
    theaterSeek: (tick: number) => e.theaterSeek(tick),
    theaterStep: (ticks: number) => e.theaterStep(ticks),
    theaterLoad: (json: string) => e.theaterLoad(json),
    theaterJson: () => e.theaterJson(),
    theaterSetSpeed: (s: number) => {
      if (THEATER_SPEEDS.includes(s as TheaterSpeed)) e.theaterSetSpeed(s as TheaterSpeed);
    },
    // Cross-engine playback equivalence (Phase 3 exit): the exact state
    // JSON the theater renders this tick — canonical key order, 1e-6
    // quantized, comparable byte-for-byte against Node's codec output.
    theaterFrameJson: () => (e['theater'] ? JSON.stringify(e['theater'].state()) : null),
    // M40 ghosts: arm/clear through the production paths (E2E).
    ghostFromLast: () => e.ghostFromLast(),
    ghostLoadJson: (json: string) => e.ghostLoadJson(json),
    ghostFromTheater: () => e.ghostFromTheater(),
    ghostClear: () => e.clearGhost(),
    setFlightControl: (mode: string) => {
      if (isFlightControlMode(mode)) e.setFlightControl(mode);
    },
    setDifficulty: (tier: string) => {
      if (isDifficultyTier(tier)) e.setDifficulty(tier);
    },
    setAssist: (level: string) => {
      if (level === 'off' || level === 'standard' || level === 'beginner') e.setAssist(level);
    },
    setWeather: (v: string) => e.setWeather(v),
    // M41 graphics: tier + granular tweaks through the production path.
    setQuality: (tier: string) => {
      if (tier === 'low' || tier === 'medium' || tier === 'high') e.setQuality(tier);
    },
    setGraphicsTweak: (key: string, value: string) => e.setGraphicsTweak(key, value),
    // M42 remapping (E2E): returns the verbatim refusal or null.
    setBinding: (action: string, code: string) => e.setBinding(action, code),
    resetBindings: () => e.resetBindings(),
    // M27 modes: live mode switch + sandbox knob patches (E2E wiring).
    setMode: (v: string) => {
      if (isGameMode(v)) e.setMode(v);
    },
    setSandbox: (patch: Partial<Record<SandboxKey, number>>) => e.setSandbox(patch),
    // M28 audio audit: live graph snapshot (state + layer gains) for E2E.
    audioState: () => e['audio'].audioState(),
    // M44 performance deep-pass: segment-recording window for the profiling
    // harness. perfReset() opens it; perfReport() closes it and returns the
    // retained per-segment stats plus the renderer workload snapshot.
    perfReset: () => e['perfReset'](),
    perfReport: () => e['perfReport'](),
    // M29 multiplayer: lobby presence through the production client.
    mpState: () => e.mp.getSnapshot(),
    // M33 tolerance/E2E hook: what the live spectating view follows now.
    followState: () => (e['liveKey'] ? { name: e['liveName'], key: e['liveKey'] } : null),
    mpCreate: (name?: string, rounds?: number, traits?: boolean) =>
      e.mp.createRoom(name ?? 'Pilot', rounds, traits),
    mpJoin: (code: string, name?: string, spectate?: boolean) =>
      e.mp.joinRoom(code, name ?? 'Pilot', spectate ?? false),
    mpLeave: () => e.mp.leave(),
    mpReady: () => e.mp.ready(),
    mpRematch: () => e.mp.rematch(),
    // Deterministic rival field for E2E ladder assertions: the live hill
    // and jumpIndex, one named tier at a time (≈5 ms).
    field: (tier: string) =>
      isDifficultyTier(tier)
        ? buildMeet(
            e['hillDef'](),
            e['profileId'],
            e['jumpIndex'],
            tier,
            undefined,
            meetField(e['fieldKind'](), e['jumper'].pick),
          ).map((r) => ({
            name: r.name,
            distanceM: r.distanceM,
            points: r.points,
          }))
        : [],
  };
}
