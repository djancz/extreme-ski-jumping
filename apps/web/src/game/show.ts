import { anyAthleteById, seededLook } from '@esj/athletes';
import type { HillDefinition } from '@esj/hills';
import type { ReplayFile } from '@esj/replay';
import type { JumpScore } from '@esj/scoring';
import { hashString } from '@esj/shared';
import { crowdCheer } from '../scene/people-look.ts';
import type { AirMode, CameraMode, GameScene } from '../scene/scene.ts';
import { t } from '../i18n.ts';
import { resultCall, startCall } from './announcer.ts';
import type { GameAudio } from './audio.ts';
import {
  AirPlayer,
  airtime,
  directorCut,
  highlight,
  isShowLevel,
  leadDistance,
  recordRival,
  rivalsAround,
  SHOW_SPEEDS,
  type OnAir,
  type ShowLevel,
  type ShowSpeed,
} from './broadcast.ts';
import type { ShowView } from './engine-types.ts';
import { readPref, storePref } from './prefs.ts';
import type { StartGates } from './start-gate.ts';
import {
  humanIdx,
  NOBODY,
  pointsBefore,
  startOf,
  type TourAthlete,
  type TourState,
} from './tournament.ts';

/** What the broadcast needs from the game around it. */
export interface ShowHost {
  readonly scene: GameScene;
  readonly audio: GameAudio;
  tour(): TourState | null;
  hill(): HillDefinition;
  tableEdgeS(): number;
  /** The player's last recorded jump and its score, for the slow motion. */
  lastReplay(): ReplayFile | null;
  score(): JumpScore | null;
  theaterOpen(): boolean;
  camera(): CameraMode;
  weather(): string;
  /** The player as the graphics name them. */
  me(): { name: string; nation: string };
  nameOf(a: TourAthlete): string;
  /** Dress the scene's jumper as the player, or as somebody else. */
  dressMe(): void;
  dressAs(who: { look?: unknown; nation?: string; bib?: number; start?: number[] }): void;
  /** Clear the turntable and the opening flight before going on the air. */
  clearStage(): void;
  notify(): void;
  /** The screen belongs to the player's own run again; `skipped`: the viewer wants no
   *  more of the others until then. */
  ended(skipped: boolean): void;
}

/**
 * The broadcast: rivals on the air (Phase 14). Holds the queue of jumps still to
 * be shown, plays them through the live scene, and knows whose result the board
 * must keep quiet about because their jump has not been shown yet.
 */
export class Show {
  level: ShowLevel;
  speed: ShowSpeed;
  /** Rivals whose jump the viewer has not seen. */
  readonly unseen = new Set<number>();
  /** Distance that takes the lead with the player's next (or current) jump. */
  leadM: number | null = null;

  private on: {
    queue: (number | OnAir)[];
    player: AirPlayer;
    index: number;
    of: number;
    /** The viewer picked a camera; the director stays out of it. */
    ownCamera: boolean;
    cut: AirMode | null;
    landed: boolean;
  } | null = null;
  /** The show after the player's jump begins at this moment. */
  private dueMs: number | null = null;
  /** Break already shown, so that a repeated attempt does not show it again. */
  private shownBreak = '';
  private leadWind = 0;
  private readonly host: ShowHost;

  constructor(host: ShowHost) {
    this.host = host;
    const level = readPref('esj-show');
    this.level = isShowLevel(level) ? level : 'all';
    const pace = Number(readPref('esj-show-speed'));
    this.speed = SHOW_SPEEDS.find((v) => v === pace) ?? 1;
  }

  /** A jump is being shown right now. */
  get running(): boolean {
    return this.on !== null;
  }

  /** The next part goes on by itself in a moment. */
  get due(): boolean {
    return this.dueMs !== null;
  }

  /** Something is on the air, or about to be: Space and R steer the show. */
  get onAir(): boolean {
    return this.running || this.due;
  }

  setLevel(level: string): void {
    if (!isShowLevel(level)) return;
    this.level = level;
    storePref('esj-show', level);
    if (level === 'off') this.skipAll();
    this.host.notify();
  }

  setSpeed(speed: number): void {
    const v = SHOW_SPEEDS.find((q) => q === speed);
    if (!v) return;
    this.speed = v;
    storePref('esj-show-speed', String(v));
    this.host.notify();
  }

  /** The viewer chose a camera themselves. */
  takeCamera(): void {
    if (this.on) this.on.ownCamera = true;
  }

  /** The player has landed: the rivals behind them stay unseen until shown. */
  holdBack(): void {
    const tour = this.host.tour();
    if (!tour || this.level === 'off') return;
    this.setUnseen(rivalsAround(tour, true));
  }

  private setUnseen(who: Iterable<number>): void {
    this.unseen.clear();
    for (const i of who) this.unseen.add(i);
  }

  /** Go on the air on its own `delayMs` from now (after the player's jump). */
  schedule(delayMs: number): void {
    if (this.host.tour() && this.level !== 'off') this.dueMs = performance.now() + delayMs;
  }

  /** A new attempt begins: whatever was about to go on the air does not. */
  cancelDue(): void {
    this.dueMs = null;
  }

  begin(afterMe: boolean): void {
    const tour = this.host.tour();
    this.dueMs = null;
    if (!tour || this.level === 'off') return;
    const key = `${tour.seed}:${tour.stageIdx}:${afterMe}`;
    const mine = tour.cells[tour.stageIdx]?.[humanIdx(tour)];
    if (this.shownBreak === key || (!afterMe && (mine || tour.phase !== 'playing'))) return;
    this.shownBreak = key;
    const around = rivalsAround(tour, afterMe);
    const queue: (number | OnAir)[] = airtime(tour, around, this.level, afterMe);
    const last = this.host.lastReplay();
    if (afterMe && last) {
      const slow = highlight(last, humanIdx(tour), this.host.score());
      if (slow) queue.unshift(slow);
    }
    this.setUnseen(around);
    const first = queue.shift();
    if (first === undefined) {
      this.unseen.clear();
      return;
    }
    this.host.clearStage();
    this.on = {
      queue,
      player: this.put(first),
      index: 1,
      of: queue.length + 1,
      ownCamera: false,
      cut: null,
      landed: false,
    };
    this.stageItem();
  }

  private put(item: number | OnAir): AirPlayer {
    return new AirPlayer(typeof item === 'number' ? recordRival(this.host.tour()!, item) : item);
  }

  /** Dress and place the athlete of the item that has just come on. */
  private stageItem(): void {
    const on = this.on!;
    const { item } = on.player;
    const tour = this.host.tour()!;
    this.host.scene.resetVisual();
    if (item.idx === humanIdx(tour)) this.host.dressMe();
    else {
      const a = tour.athletes[item.idx]!;
      // Jumpers with a lower number who got no airtime have jumped by now.
      const bibs = tour.bibs[tour.stageIdx]!;
      const waiting = new Set(on.queue.filter((q) => typeof q === 'number'));
      for (const i of [...this.unseen])
        if (bibs[i]! < bibs[item.idx]! && !waiting.has(i)) this.unseen.delete(i);
      const gate = startOf(tour, tour.stageIdx, item.idx);
      this.host.dressAs({
        look: a.athleteId
          ? anyAthleteById(a.athleteId)!.look
          : seededLook(a.country, hashString(a.name)),
        nation: a.country,
        bib: bibs[item.idx]!,
        start: [gate.jury + gate.request],
      });
      const name = this.host.nameOf(a);
      this.host.audio.reset();
      if (this.speed === 1)
        this.host.audio.announce(startCall({ name, nation: a.country, bib: bibs[item.idx]! }), 0.3);
    }
    on.landed = false;
    on.cut = null;
    this.host.scene.setLeadLine(this.lead());
    this.host.notify();
  }

  /** Total the leader has at this point of the broadcast, without `except`. */
  private leaderTotal(except: number): number | null {
    const tour = this.host.tour()!;
    let best: number | null = null;
    tour.athletes.forEach((_, i) => {
      if (i === except || this.unseen.has(i) || !tour.revealed[tour.stageIdx]?.[i]) return;
      const total = this.totalNow(i);
      if (total !== null && (best === null || total > best)) best = total;
    });
    return best;
  }

  /** Points that count in the present competition, with this stage's jump. */
  private totalNow(i: number): number | null {
    const tour = this.host.tour()!;
    const cell = tour.cells[tour.stageIdx]?.[i];
    return cell ? cell.points + this.broughtAlong(i) : null;
  }

  private broughtAlong(i: number): number {
    const tour = this.host.tour()!;
    // The rounds of the Four Hills are competitions of their own on the air.
    return tour.format.qualifies ? 0 : pointsBefore(tour, i, tour.stageIdx);
  }

  /** The distance that takes the lead for the jump on the air. */
  private lead(): number | null {
    const { item } = this.on!.player;
    if (item.kind === 'highlight' || !item.score) return null;
    const leader = this.leaderTotal(item.idx);
    if (leader === null) return null;
    const tour = this.host.tour()!;
    const s = startOf(tour, tour.stageIdx, item.idx);
    return leadDistance(
      this.host.hill(),
      leader,
      this.broughtAlong(item.idx),
      item.score.windMs,
      s,
    );
  }

  /** The line for the player's own jump follows the wind until the takeoff. */
  updateLeadLine(run: {
    phase: string;
    atStart: boolean;
    windMs: number;
    gates: StartGates;
  }): void {
    const tour = this.host.tour();
    if (!tour || humanIdx(tour) === NOBODY || tour.cells[tour.stageIdx]?.[humanIdx(tour)]) {
      if (this.leadM !== null) this.host.scene.setLeadLine((this.leadM = null));
      return;
    }
    if (run.phase !== 'inrun') return;
    const leader = this.leaderTotal(humanIdx(tour));
    this.leadWind = run.atStart ? run.windMs : this.leadWind + (run.windMs - this.leadWind) * 0.08;
    const next =
      leader === null
        ? null
        : leadDistance(
            this.host.hill(),
            leader,
            this.broughtAlong(humanIdx(tour)),
            this.leadWind,
            run.gates,
          );
    if (next !== this.leadM) this.host.scene.setLeadLine((this.leadM = next));
  }

  /** One frame of the show; false when the player's own run is on screen. */
  step(dt: number, now: number): boolean {
    if (this.dueMs !== null && now >= this.dueMs) this.begin(true);
    const on = this.on;
    if (!on || this.host.theaterOpen()) return false;
    const { scene, audio } = this.host;
    const { player } = on;
    const cut = player.advance(dt, this.speed);
    if (player.done) {
      this.next();
      return this.running;
    }
    const view = player.view();
    const landingS = player.from('landing');
    if (player.item.kind === 'jump' && landingS !== null && landingS >= 0 && !on.landed) {
      on.landed = true;
      this.unseen.delete(player.item.idx);
      const e = player.item.file.events.find((q) => q.kind === 'landing');
      if (e?.kind === 'landing') {
        const { kM, hsM, country } = this.host.hill();
        const cheer = crowdCheer(e.outcome, e.distanceM, kM, hsM);
        const rank = this.rankOf(player.item.idx);
        const fell = e.outcome === 'fall' || e.outcome === 'crash';
        const nation = this.host.tour()!.athletes[player.item.idx]!.country;
        audio.landingEvent(e.normalImpactMs, e.outcome, e.telemarkQuality, scene.envStats().crowd, {
          cheer,
          lead: rank === 1,
          home: nation === country,
        });
        const points = player.item.score?.totalPoints ?? null;
        if (this.speed <= 2)
          audio.announce(resultCall({ distanceM: e.distanceM, points, rank, fell }), 1.2);
        scene.landingKick(e.normalImpactMs, fell);
        scene.cheer(cheer);
      }
      this.host.notify();
    }
    const wanted = on.ownCamera
      ? this.host.camera()
      : (player.segment.camera ??
        directorCut(view, player.from('takeoff'), landingS, player.item.idx));
    if (cut || (wanted !== on.cut && on.cut !== null)) scene.cut();
    on.cut = wanted;
    const wind = { alongMs: player.item.score?.windMs ?? 0, verticalMs: 0 };
    scene.update(view, dt, wanted, false, wind);
    audio.frame({
      phase: view.phase,
      speedMs: view.speed,
      gapM: view.heightAboveSurfaceM,
      closing: view.phase === 'flight' && view.vy < 0,
      wobble: view.wobble,
      gateDistM: null,
      gateTimeS: null,
      windAlongMs: wind.alongMs,
      weather: this.host.weather(),
      crowd: scene.envStats().crowd,
      ...scene.audienceFor(view.trackS - this.host.tableEdgeS()),
      kM: this.host.hill().kM,
    });
    return true;
  }

  private next(): void {
    const on = this.on;
    if (!on) return;
    this.unseen.delete(on.player.item.idx);
    const next = on.queue.shift();
    if (next === undefined) {
      this.end();
      return;
    }
    on.index++;
    on.player = this.put(next);
    this.stageItem();
  }

  /** Space: the next jump. Before the show has begun it begins at once. */
  skipOne(): void {
    if (this.on) this.next();
    else if (this.dueMs !== null) this.dueMs = 0;
  }

  /** R: straight to the player's own turn, or to the final board. */
  skipAll(): void {
    const tour = this.host.tour();
    if (this.dueMs !== null && tour) this.shownBreak = `${tour.seed}:${tour.stageIdx}:true`;
    this.dueMs = null;
    this.end(false, true);
  }

  /** Give the scene back to the player's own run; `quietly` when that run begins anew. */
  end(quietly = false, skipped = false): void {
    this.unseen.clear();
    if (!this.on) return;
    this.on = null;
    this.host.scene.setLeadLine(null);
    this.leadM = null;
    this.host.scene.resetVisual();
    this.host.dressMe();
    this.host.audio.reset();
    this.host.notify();
    if (!quietly) this.host.ended(skipped);
  }

  /** Place among all jumps of this stage that have been on the air. */
  rankOf(idx: number): number | null {
    const tour = this.host.tour()!;
    const total = this.totalNow(idx);
    if (total === null) return null;
    return (
      1 +
      tour.athletes.filter(
        (_, i) =>
          i !== idx &&
          !this.unseen.has(i) &&
          tour.revealed[tour.stageIdx]?.[i] &&
          (this.totalNow(i) ?? -Infinity) > total,
      ).length
    );
  }

  view(): ShowView | null {
    const on = this.on;
    const tour = this.host.tour();
    if (!on || !tour) return null;
    const { item } = on.player;
    const a = tour.athletes[item.idx]!;
    const isPlayer = item.idx === humanIdx(tour);
    const me = this.host.me();
    const s = item.score;
    const start = startOf(tour, tour.stageIdx, item.idx);
    const total = this.totalNow(item.idx) ?? 0;
    return {
      kind: item.kind,
      name: isPlayer ? me.name || t('YOU') : this.host.nameOf(a),
      nation: isPlayer ? me.nation : a.country,
      bib: tour.bibs[tour.stageIdx]![item.idx]!,
      isPlayer,
      index: on.index,
      of: on.of,
      speed: this.speed,
      result:
        s && (on.landed || item.kind === 'highlight')
          ? {
              distanceM: s.distanceM,
              points: s.totalPoints,
              total,
              rank: this.rankOf(item.idx) ?? 1,
              marks: s.judgeScores,
              droppedHigh: s.droppedHigh,
              droppedLow: s.droppedLow,
              windPoints: s.windPoints,
              gatePoints: s.gatePoints,
              outcome: item.file.header.outcome ?? '',
            }
          : null,
      gate: start.jury + start.request,
      leadM: this.lead(),
    };
  }
}
