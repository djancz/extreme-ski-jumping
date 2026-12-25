import {
  buildHill,
  getHill,
  HILL_CATALOG,
  PROC_ID_PREFIX,
  type BuiltHill,
  type HillDefinition,
} from '@esj/hills';
import { clampSeedInput, nextSeedRoll, parseProcSeed, resolveProcHill } from './prochills.ts';
import { ghostInfo, ghostRejectReason, GhostRunner } from './ghost.ts';
import {
  createSimulation,
  PROFILES,
  TAKEOFF_PRESS_WINDOW_M,
  ABILITY_KEYS,
  abilityTag,
  applyAbilities,
  isPlain,
  isPlainStart,
  START_GATE_M,
  startTag,
  type StartConditions,
  NO_ABILITIES,
  type Abilities,
  tuningLabels,
  unsteadinessDeg,
  type AssistLevel,
  type LandingOutcome,
  type PlayerCommand,
  type ProfileId,
  type SimEvent,
  type SimState,
  type Simulation,
  type TuningProfile,
} from '@esj/sim';
import {
  TELEMETRY_CONTRACT_VERSION,
  runJumpOnHill,
  type TelemetryFrame,
  type TelemetryStream,
} from '@esj/headless';
import {
  computeJumpScore,
  requestedGatePoints,
  SCORING_RULES,
  startGatePoints,
  type JumpScore,
  type JumpScoreInput,
} from '@esj/scoring';
import { hashString } from '@esj/shared';
import {
  PAD,
  PAD_ACTIONS,
  PadReader,
  stickShift,
  type PadFamily,
  type PadFrame,
} from './gamepad.ts';
import type { PadCommand } from '../ui/pad-menu.ts';
import {
  configHashString,
  decodeReplay,
  encodeReplay,
  quantizeCommand,
  ReplayRecorder,
  type ReplayFile,
} from '@esj/replay';
import { GameAudio, readVolumes, type Volumes } from './audio.ts';
import { resultCall, startCall } from './announcer.ts';
import { MpClient } from './net.ts';
import type { ScoreClaim } from '@esj/net';
import { interpSimState } from './interp.ts';
import { LiveFeed, poseFromState, poseToState } from './livefeed.ts';
import { buildAttribution, corridorPaths, predictLandingM, type Attribution } from './analysis.ts';
import {
  alphaAimFromPointer,
  dragPitchCmd,
  FollowLoop,
  PointerVelocityEstimator,
  type FlightControlMode,
} from './flight-control.ts';
import {
  bestFor,
  createRecordStore,
  isRecord,
  jumperOf,
  OWN_JUMPER,
  type JumpRecordEntry,
} from './records.ts';
import { anyAthleteById, isKitNation, readLook, seededLook } from '@esj/athletes';
import { meetField, type FieldKind } from './rivals.ts';
import {
  bookEvent,
  decodeSeason,
  encodeSeason,
  eventField,
  eventFormat,
  eventResult,
  eventSeed,
  nextEvent,
  SEASON_KEY,
  seasonOver,
  startSeason,
  type SeasonState,
} from './season.ts';
import { crowdCheer } from '../scene/people-look.ts';
import { devHook } from './dev-hook.ts';
import { Show } from './show.ts';
import {
  AUTO_LEVELS,
  AutoQuality,
  handLabel,
  isTouchDevice,
  TouchStick,
  type Hand,
} from './touch.ts';
import { startTeamEvent, isTeamKind } from './team.ts';
import {
  bookChampEvent,
  CHAMP_KEY,
  champEvents,
  champOver,
  decodeChamp,
  encodeChamp,
  FLYING_HILLS,
  isChampId,
  nextChampEvent,
  startChamp,
  startChampEvent,
  type ChampId,
  type ChampState,
} from './championship.ts';
import {
  careerView,
  champView,
  podiumView,
  retryHint,
  seasonView,
  tourView,
  type Naming,
} from './event-views.ts';
import {
  activeJumper,
  cleanName,
  decodeJumper,
  decodeNames,
  DEFAULT_JUMPER,
  encodeJumper,
  encodeNames,
  JUMPER_KEY,
  NAMES_KEY,
  shownName,
  type ActiveJumper,
  type AthleteNames,
  type MyJumper,
} from './my-jumper.ts';
import {
  addFriend,
  attachBest,
  attemptsLeft,
  bestOf,
  checkShared,
  DAILY_KEY,
  dailyFor,
  dateAfter,
  dateOf,
  dayOf,
  decodeBook,
  encodeBook,
  isDate,
  isSharedJump,
  settleAttempt,
  shareJump,
  spendAttempt,
  streak,
  type Daily,
  type DailyBook,
} from './daily.ts';
import { ReplayTheater, theaterTrailPoints, type TheaterSpeed } from './theater.ts';
import {
  isWeatherId,
  WEATHERS,
  weatherForAuto,
  type WeatherId,
  type WeatherSpec,
} from './weather.ts';
import {
  compPlayerRank,
  compStandings,
  jumpRound,
  meetEntries,
  newMeetState,
  type MeetState,
} from './meet.ts';
import {
  FOUR_HILLS,
  advanceStage,
  closeStage,
  NOBODY,
  humanIdx,
  playerBib,
  recordHumanJump,
  stageHillId,
  startOf,
  startTournament,
  type TourState,
} from './tournament.ts';
import {
  CAREER_STORAGE_KEY,
  DIVISIONS,
  bookWeekend,
  currentEvent,
  encodeCareer,
  fieldOf,
  weekendResult,
  type CareerEventRef,
  type CareerState,
} from './career.ts';
import { ghostBestPoints, ghostEntries, type GhostEntry } from './ghosts.ts';
import { DEFAULT_DIFFICULTY, type DifficultyTier } from './difficulty.ts';
import { InputController } from './input.ts';
import {
  conditionsOf,
  corridorMs,
  FREE_MAX,
  gateInput,
  hasStartGates,
  Jury,
  LIGHT,
  newLight,
  forejumpersM,
  REQUEST_MAX,
  requestReachM,
  scoreParams,
  stepLight,
  TOP_GATE,
  type StartGates,
  type StartLight,
} from './start-gate.ts';
import { drillById, evaluateDrill, kBandM, type DrillId, type DrillVerdict } from './drills.ts';
import { buildStatsView, recordTags } from './stats.ts';
import {
  loadSandboxParams,
  mergeSandbox,
  sandboxSimConfig,
  sandboxTag,
  saveSandboxParams,
  type SandboxKey,
  type SandboxParams,
} from './sandbox.ts';
import { fictionalLabels, hillGroup, type HillGroup } from './hillgroups.ts';
import { themeOf } from '../scene/themes.ts';
import {
  challengeFor,
  challengeLabel,
  extremeLadder,
  GIANT_HS_M,
  isRoomHill,
  isExtremeLadderHill,
  judgeChallenge,
  type ExtremeChallenge,
  type ExtremeVerdict,
} from './extreme.ts';
import {
  CAMERA_LABELS,
  CAMERA_MODES,
  type CameraMode,
  GameScene,
  type QualityTier,
} from '../scene/scene.ts';
import {
  DEFAULT_TWEAKS,
  encodeTweaks,
  isTweakKey,
  isTweakValue,
  resolveGraphics,
  type GraphicsTweaks,
} from './graphics.ts';
import {
  customSummary,
  decodeBindings,
  encodeBindings,
  isBindAction,
  type BindAction,
  labelList,
  withBinding,
  type BindingMap,
} from './bindings.ts';
import { FrameRecorder, type SegmentStat } from './perf.ts';
import {
  ASSIST_HINT_FALLS,
  GUST_WARN_S,
  gustWarning,
  keyShift,
  mouseShift,
  readBalance,
  tumbleReason,
  unsettledNote,
  type BalanceControl,
} from './balance.ts';
import {
  AttitudeHold,
  autoV,
  MP_AUTO_GO_S,
  primaryAction,
  readControlPrefs,
  TELEMARK_CUE_TTC_S,
  timeToContactS,
  TIMING_BAR_LEAD_S,
  timingBar,
  writeControlPrefs,
  AGAIN_AFTER_LANDING_S,
  type ControlPrefs,
} from './controls.ts';
import { fx, getLang, setLang, t, tuningLabelText, type Lang } from '../i18n.ts';
import {
  advanceLevel,
  BALANCE_DRILL_HILL,
  BALANCE_DRILL_LEAD_S,
  BALANCE_LEVELS,
  BalanceMeter,
  balanceTip,
  calmPct,
  clampLevel,
  readBalanceLevel,
  writeBalanceLevel,
} from './balance-drill.ts';

import {
  GHOST_MODES,
  type DailyView,
  type E2eProbe,
  type GameMode,
  type HudCue,
  type HudSnapshot,
  type LandingEvent,
  type LastEntryView,
  type LiveFrame,
  type PodiumView,
  type TeamPrefs,
  type SeasonView,
  type StartGateView,
  type TourView,
} from './engine-types.ts';
import {
  dropPref,
  readAssist,
  readBalanceControl,
  readBindings,
  readCameraPref,
  readCareerStore,
  readDifficulty,
  readFlightControl,
  readGraphics,
  readPref,
  readProcSeed,
  readProfilePref,
  readQuality,
  readWeatherPref,
  safeStorage,
  storePref,
} from './prefs.ts';

export * from './engine-types.ts';

export const TICK_HZ = 240;
/** Modes whose jumps belong to an event of the tournament machine. */
const EVENT_MODES: readonly GameMode[] = ['tournament', 'career', 'season', 'team', 'champ'];

function readTeamPrefs(json: string | null): TeamPrefs {
  const p: TeamPrefs = { kind: 'team', nation: '', role: 'one' };
  try {
    const o = JSON.parse(json ?? '{}') as Partial<Record<keyof TeamPrefs, unknown>> | null;
    if (isTeamKind(o?.kind)) p.kind = o.kind;
    if (isKitNation(o?.nation)) p.nation = o.nation;
    if (o?.role === 'all') p.role = 'all';
  } catch {
    /* damaged: the defaults */
  }
  return p;
}

const GESTURES = ['keydown', 'pointerup', 'click'] as const;
const SIM_DT = 1 / TICK_HZ;
const TEL_EVERY = 8; // sim ticks per telemetry frame → 30 Hz overlay contract stream
const SNAPSHOT_EVERY_TICKS = 60; // full-state snapshots in replays (ADR-0006)

const padAction = (button: number): BindAction | null =>
  (Object.entries(PAD_ACTIONS).find(([, b]) => b === button)?.[0] as BindAction | undefined) ??
  null;

const MENU_COMMANDS: Partial<Record<number, PadCommand>> = {
  [PAD.up]: 'up',
  [PAD.down]: 'down',
  [PAD.left]: 'left',
  [PAD.right]: 'right',
  [PAD.south]: 'ok',
  [PAD.east]: 'back',
};

/**
 * Game engine: fixed-timestep simulation stepping with interpolated
 * presentation, keyboard input → PlayerCommand translation, telemetry
 * recording (contract v1) and the HUD store. The simulation itself stays in
 * @esj/sim — the engine only drives it and renders the states.
 */
export class GameEngine {
  private readonly mount: HTMLElement;
  private readonly scene: GameScene;
  private readonly input: InputController;
  private readonly builtCache = new Map<string, BuiltHill>();
  private readonly listeners = new Set<() => void>();

  private hillId: string;
  private profileId: ProfileId = readProfilePref();
  private jumpIndex = 0;
  private sim: Simulation;
  private prev: SimState;
  private curr: SimState;
  private acc = 0;
  private raf = 0;
  private lastFrameMs = 0;
  private fps = 60;
  private hudAccum = 0;
  // M44: frame-segment profiling. Records only between __esj.perfReset() and
  // perfReport(); while off, the loop pays one boolean check per mark.
  private readonly perf = new FrameRecorder(() => performance.now());
  private perfOn = false;
  private snapshot: HudSnapshot;

  private frames: TelemetryFrame[] = [];
  private trailSent = 0;
  // Replay recording (M23): one recorder per jump; the finished ReplayFile
  // survives restart() so the last jump stays exportable from the console.
  private rec: ReplayRecorder | null = null;
  private lastReplay: ReplayFile | null = null;
  /** M30: observables the last jump was scored with (mp submission payload). */
  private lastScoreClaim: ScoreClaim | null = null;
  /** M30: turn key the auto-restart/submit already consumed (one per turn). */
  private mpConsumedTurn: string | null = null;
  /** M32: turn whose submission is in flight (sent or queued through a
   *  dropout). Clears when the board shows the result or the turn moved on. */
  private mpSubmitTurn: string | null = null;
  /** M34: last observed match phase edge into FINAL (records refresh once). */
  private mpWasFinal = false;
  // Live spectating (M33): the waiting side follows the current jumper's
  // pose stream through the same scene path as a local flight. Purely
  // presentational — the local sim is never touched by a pose frame.
  private liveFeed: LiveFeed | null = null;
  private liveKey: string | null = null;
  private liveName = '';
  private liveHillId: string | null = null;
  /** Jumper side: pacing for the outgoing stream (~12/s). */
  private lastPoseSentMs = 0;
  // Replay Theater (M24): pure playback over a ReplayFile; while open the
  // live sim is untouched and the scene renders recorded states.
  private theater: ReplayTheater | null = null;
  private theaterTrajectory = true;
  private replayError: string | null = null;
  private takeoffT: number | null = null;
  private takeoff: HudSnapshot['takeoff'] = null;
  /** Did any takeoff press reach the sim this attempt? (no → passive hop) */
  private takeoffPressed = false;
  /** Phase 7 control scheme + start bar state. */
  private controlPrefs: ControlPrefs = readControlPrefs(null);
  private atStart = false;
  // Start gates and the traffic light (Phase 18, start-gate.ts).
  private gatesOn = readPref('esj-gates') !== 'off';
  private gates: StartGates = TOP_GATE;
  /** Stage the request was made for; the next one starts from the jury's gate. */
  private requestFor = '';
  private light: StartLight | null = null;
  private barTicks = 0;
  /** Headwind over the slope, smoothed as a jury reads it, and its usual value now. */
  private barWind = 0;
  private prevailing = 0;
  private goArmed = false;
  /** The player is busy with a menu, the boards or turning the phone: the green waits. */
  busy = false;
  /** When the room started waiting for this parked pilot (performance.now). */
  private mpParkedMs: number | null = null;
  private readonly attitude = new AttitudeHold();
  // Balance profiles (Phase 8, ADR-0017).
  private balanceControl: BalanceControl = readBalanceControl();
  private weightShift = 0;
  /** Strongest gust of the last second, for explaining a tumble. */
  private gustPeak = { ms: 0, timeS: -9 };
  /** Why this jump lost its balance or its telemark; null = nothing to say. */
  private balanceNote: string | null = null;
  /** Unassisted falls in a row — the result then offers the Standard assist. */
  private fallStreak = 0;
  private readonly liveSubs = new Set<(f: LiveFrame) => void>();
  private readonly live: LiveFrame = {
    phase: 'inrun',
    atStart: false,
    cue: 'roll-in',
    timingBar: null,
    alphaDeg: 0,
    bandDeg: 0,
    targetDeg: null,
    balance: null,
  };
  /** Sim time of the last press refused as too early (HUD flash). */
  private earlyPressT: number | null = null;
  private landing: LandingEvent | null = null;
  private attribution: Attribution | null = null;
  private score: JumpScore | null = null;
  private records = createRecordStore();
  private pbEntry: JumpRecordEntry | null = null;
  private newRecord = false;
  private mode: GameMode = 'quick';
  // M27 Extreme Mode: the legend bar for the live hill, plus this attempt's verdict.
  private extremeChallenge: ExtremeChallenge | null = null;
  private extremeVerdict: ExtremeVerdict | null = null;
  // M27 Sandbox Mode: clamped physics knobs, persisted, applied per new sim.
  private sandboxParams: SandboxParams = loadSandboxParams();
  /** M39 sandbox seed input (persisted like the other knobs). */
  private procSeed: number = readProcSeed();
  /** M40: armed ghost opponent + its honest readouts (see ghost.ts). */
  private ghost: GhostRunner | null = null;
  private ghostError: string | null = null;
  /** Signed metres: my last landed jump minus the ghost's recorded one. */
  private ghostDeltaM: number | null = null;
  private lastEntry: LastEntryView | null = null;
  private drill: DrillId = 'takeoff-k';
  private readonly audio: GameAudio;
  /** M29 multiplayer presence client — presentation-only, like audio. */
  readonly mp = new MpClient();
  private volumes: Volumes = readVolumes(readPref('esj-sound'));
  /** Browsers let sound begin only from a finished gesture; any will do. */
  private readonly onGesture = (): void => {
    this.audio.unlock();
    this.dropGestures();
  };
  private dropGestures(): void {
    for (const g of GESTURES) window.removeEventListener(g, this.onGesture);
  }

  setVolumes(patch: Partial<Volumes>): void {
    this.volumes = { ...this.volumes, ...patch };
    storePref('esj-sound', JSON.stringify(this.volumes));
    this.audio.setVolumes(this.volumes);
    this.notify();
  }
  /** M42: sound toggle — fired through the remappable bindings (KeyM default). */
  toggleMute(): void {
    this.audio.setMuted(!this.audio.isMuted);
    storePref('esj-mute', this.audio.isMuted ? '1' : '0');
    this.notify();
  }
  private drillVerdict: DrillVerdict | null = null;
  private drillStreak = 0;
  /** Balance drill (Phase 10): wind level, this flight's meter, and its advice. */
  private balanceLevel = readBalanceLevel(safeStorage());
  private balanceMeter = new BalanceMeter();
  private balanceTip: string | null = null;
  private balanceLevelUp = false;
  private comp: MeetState | null = null;
  /** M36: live Four Hills tournament state (null outside tournament mode). */
  private tour: TourState | null = null;
  /** M37 career profile (ADR-0015): persists across modes, played in career. */
  private career: CareerState = readCareerStore();
  /** Coordinates of the career weekend the live event belongs to (null = none). */
  private careerEvent: CareerEventRef | null = null;
  /** Profile/assist changed mid-weekend → the weekend can no longer count. */
  private careerEventClean = true;
  /** Did the last save actually reach localStorage? The panel admits when not. */
  private careerSaved = true;
  private flightWindSum = 0;
  private flightWindTicks = 0;
  private takeoffExitV = 25;
  private takeoffTimingErrS = 0;
  private predSmoothed: number | null = null;
  private wasStance = false;
  private teleLockedT: number | null = null;
  private overlayOn = false;
  private cameraMode: CameraMode = readCameraPref();
  // Mouse flight control (M17): pointer state, velocity estimate, guide flag.
  private flightControl: FlightControlMode = 'hold';
  // Difficulty axes (M20): rival field strength + player assist level.
  private difficulty: DifficultyTier = DEFAULT_DIFFICULTY;
  private assist: AssistLevel = 'off';
  // Weather & time-of-day (M26): cosmetic staging, 'auto' = per-hill identity.
  private weatherPref: 'auto' | WeatherId = 'auto';
  // Graphics (M41): tier preset + granular overrides, all presentation-only.
  private quality: QualityTier = 'medium';
  private tweaks: GraphicsTweaks = { ...DEFAULT_TWEAKS };
  /** M42: remappable key map (data-driven, persisted; input layer only). */
  private bindings: BindingMap = decodeBindings(null);
  // Record book overlay (M21).
  private statsOpen = false;
  private pointerNy = 0.5;
  private pointerPrevY: number | null = null;
  private readonly pointerVel = new PointerVelocityEstimator();
  private readonly followLoop = new FollowLoop();
  private ribbonShown = false;

  constructor(mount: HTMLElement, hillId = 'proto-100') {
    this.mount = mount;
    this.hillId = hillId;
    this.scene = new GameScene(mount);
    this.quality = readQuality();
    this.tweaks = readGraphics();
    if (isTouchDevice() && readPref('esj-quality') === null) {
      this.auto = AutoQuality.decode(readPref('esj-auto-quality'));
      const l = AUTO_LEVELS[this.auto.level]!;
      this.quality = l.quality;
      this.tweaks = { ...this.tweaks, renderScale: l.renderScale };
    }
    this.applyGraphics();
    this.scene.setHill(this.built());
    this.scene.setTakeoffGate(this.profile().takeoff.idealLeadM);
    this.gateLeadM = this.profile().takeoff.idealLeadM;
    this.audio = new GameAudio(readPref('esj-mute') === '1', this.volumes);
    this.show = new Show({
      scene: this.scene,
      audio: this.audio,
      tour: () => this.tour,
      hill: () => this.hillDef(),
      tableEdgeS: () => this.built().poly.marks.tableEdgeS,
      lastReplay: () => this.lastReplay,
      score: () => this.score,
      theaterOpen: () => this.theater !== null,
      camera: () => this.cameraMode,
      weather: () => this.weatherId(),
      me: () => this.active(),
      nameOf: (a) => this.rivalName(a),
      dressMe: () => this.dressJumper(),
      dressAs: (who) => this.dressAs(who),
      clearStage: () => {
        this.jumperPreview = false;
        this.scene.setJumperPreview(false);
        this.scene.skipIntro();
      },
      notify: () => this.notify(),
      ended: (skipped) => this.afterShow(skipped),
    });
    this.bindings = readBindings();
    this.controlPrefs = readControlPrefs(safeStorage(), import.meta.env.DEV);
    this.input = new InputController(this.bindings, {
      onKeyboard: () => {
        this.setPad(null);
        this.setTouch(false);
      },
      onRestart: () => (this.show.onAir ? this.show.skipAll() : this.restart()),
      onCycleCamera: () => this.cycleCamera(),
      onSetCamera: (i) => this.setCamera(i),
      onToggleOverlay: () => this.toggleOverlay(),
      onToggleStats: () => this.toggleStats(),
      onToggleTheater: () => this.toggleTheater(),
      // M42: mute joins the remappable data map — it used to be a second
      // hardcoded KeyM listener outside the input pipeline.
      onToggleMute: () => this.toggleMute(),
      onToggleRibbon: () =>
        this.setGraphicsTweak('ribbon', this.tweaks.ribbon === 'off' ? 'auto' : 'off'),
      onStartGate: (by) => this.setStartRequest(this.gates.request + by),
    });
    this.input.setTakeoffScheme(this.controlPrefs.takeoff);
    this.input.attach();
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerdown', this.onPointerDown);
    mount.addEventListener('pointerdown', this.onHillDown);
    window.addEventListener('pointermove', this.onHillMove);
    window.addEventListener('pointerup', this.onHillUp);
    window.addEventListener('pointercancel', this.onHillUp);
    this.flightControl = readFlightControl();
    this.difficulty = readDifficulty();
    this.assist = readAssist();
    this.weatherPref = readWeatherPref();
    this.saveCareer(); // M37: persist the profile on boot (fresh or loaded)
    this.jumper = decodeJumper(readPref(JUMPER_KEY));
    this.names = decodeNames(readPref(NAMES_KEY)) ?? {};
    this.dressJumper();
    // A career nobody has raced in yet takes the World Cup field.
    if (!this.career.seasons[0]!.weekends.length) this.career.field = this.fieldKind();
    this.scene.applyWeather(this.weatherSpec());
    this.sim = this.createSim();
    this.newRecorder();
    // Every jump waits on the start bar for the player's go (Phase 7 review
    // P1; since Phase 8 always, and at the very top of the inrun).
    this.parkOnBar(false);
    this.audio.reset();
    this.curr = this.sim.getState();
    this.prev = this.curr;
    this.refreshPb();
    this.snapshot = this.buildSnapshot();
    // M29 multiplayer wiring — last, because the connecting state notifies
    // (rebuilds the snapshot), which needs the fully built engine above.
    this.mp.subscribe(() => {
      // M33: the stream belongs to a (round, jumper) turn — when the server's
      // match view names someone else, following ends and our own hill comes
      // back. (Placed before the turn logic below so a restart for MY turn
      // never renders one stale remote frame.)
      const s0 = this.mp.getSnapshot();
      if (s0.code !== null && this.daily) this.setMode('quick');
      if (
        this.liveKey &&
        (!s0.match ||
          s0.match.phase !== 'round' ||
          `${s0.match.round}:${s0.match.turnId}` !== this.liveKey)
      )
        this.endLiveFollow();
      // M34: a match reaching FINAL means the server just wrote persistent
      // history — refresh the hill records so the panel shows them live.
      const isFinal = s0.match?.phase === 'final';
      if (isFinal && !this.mpWasFinal) this.mp.fetchRecords(this.hillId);
      this.mpWasFinal = isFinal;
      // M30: the room waiting for MY jump and I'm standing still → start the
      // attempt for me (mirrors pressing R; a jump already in flight counts).
      // Exactly once per turn: a submission marks the same turn consumed so
      // no late or stale message can launch a phantom second attempt. A
      // waiting phase (rematch/new match) re-arms the marker.
      const snap = this.mp.getSnapshot();
      const match = snap.match;
      // M31 refusal honesty: a refused submission is
      // dead for this attempt — the server records nothing refused and keeps
      // my turn — so drop the in-flight mark. The same turn re-arms, the
      // attempt restarts, and a fresh jump resubmits instead of freezing.
      if (
        snap.error === 'resim-mismatch' ||
        snap.error === 'bad-replay' ||
        snap.error === 'bad-config'
      )
        this.mpSubmitTurn = null;
      if (match && match.phase === 'waiting') this.mpConsumedTurn = null;
      if (!match || match.phase !== 'round' || match.turnId !== snap.youId) {
        // The server moved the turn — my submission was recorded or honestly
        // refused; nothing stays "in flight".
        if (match) this.mpSubmitTurn = null;
        this.notify();
        return;
      }
      const turnKey = `${match.round}:${match.turnId}`;
      // M32: the standings row is the truth — if my current-round cell is
      // empty the room still waits for MY jump, even when a dropout made me
      // consume this turn before (a submission queued during the drop can be
      // refused once the turn passed). Restart instead of freezing; but a
      // submission still in flight is exactly the stale-view window the M30
      // phantom-jump guard exists for, so only an unclaimed turn restarts.
      const myCell = match.rows.find((r) => r.playerId === snap.youId)?.entries[match.round - 1];
      if (myCell) this.mpSubmitTurn = null;
      if (
        this.curr.phase === 'stopped' &&
        (this.mpConsumedTurn !== turnKey || (!myCell && this.mpSubmitTurn !== turnKey))
      ) {
        this.mpConsumedTurn = turnKey;
        // System restart at turn start — not a player restart. The pilot goes
        // when ready; mpAutoGo keeps an absent one from stalling the room.
        this.restartNow();
      }
      this.notify();
    });
    // M33 live spectating: relayed poses rebuild remote sim states and drive
    // the scene directly. A pose frame is only trusted while the SERVER's
    // match view says its sender is the jumper — a stale or spoofed stream
    // can therefore never hijack the view outside a live turn.
    this.mp.onPose((from, hillId, phase, s) => {
      const snap = this.mp.getSnapshot();
      const match = snap.match;
      if (!match || match.phase !== 'round' || match.turnId !== from || from === snap.youId) return;
      try {
        this.builtFor(hillId); // unknown hill → nothing renderable: ignore honestly
      } catch {
        return;
      }
      const key = `${match.round}:${from}`;
      let feed = this.liveFeed;
      if (this.liveKey !== key) {
        this.liveKey = key;
        this.liveName = snap.players.find((p) => p.id === from)?.name ?? 'a pilot';
        this.liveHillId = hillId;
        this.dressAs(snap.players.find((p) => p.id === from)?.jumper ?? {});
        feed = new LiveFeed();
        this.liveFeed = feed;
        // Visual swap only: the local simulation keeps its own hill.
        this.setSceneHill(hillId !== this.hillId ? hillId : null);
      }
      if (!feed) return; // cannot happen while a liveKey exists; belt & braces
      feed.push(performance.now(), poseToState(phase, s));
    });
    // Invite link: /?room=CODE[&spectate=1] joins straight from the URL,
    // under the pilot's saved name (the same key the HUD panel persists).
    // A mistyped code is NOT filtered out here — it is sent and answered
    // honestly by the server (`unknown-room`), never a silent no-op.
    const url = new URLSearchParams(window.location.search);
    const roomParam = url.get('room');
    const joinedName = readPref('esj-mp-name') || 'Pilot';
    if (roomParam && roomParam.trim())
      this.mp.joinRoom(roomParam.trim().toUpperCase(), joinedName, url.has('spectate'));
    else if (url.has('daily')) this.openDaily(url.get('daily'));
  }

  // ── lifecycle ─────────────────────────────────────────────────────────────

  start(): void {
    this.lastFrameMs = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    // Audio needs a user gesture (autoplay policy); M toggles sound.
    for (const g of GESTURES) window.addEventListener(g, this.onGesture);
    window.addEventListener('pointerup', this.keepAwake);
    document.addEventListener('visibilitychange', this.keepAwake);
    if (import.meta.env.DEV) {
      window.__esj = devHook(this);
    }
  }

  dispose(): void {
    this.closeTheater();
    cancelAnimationFrame(this.raf);
    this.input.detach();
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.keepAwake);
    document.removeEventListener('visibilitychange', this.keepAwake);
    void this.wake?.release();
    this.mount.removeEventListener('pointerdown', this.onHillDown);
    window.removeEventListener('pointermove', this.onHillMove);
    window.removeEventListener('pointerup', this.onHillUp);
    window.removeEventListener('pointercancel', this.onHillUp);
    this.dropGestures();
    this.audio.dispose();
    this.mp.dispose();
    this.scene.dispose();
    delete window.__esj;
  }

  /** What the primary key does after a landing, for a button. */
  goOn(): void {
    if (this.show.onAir) this.show.skipOne();
    else this.restart();
  }

  /** Fairness rule: a room match grants ONE attempt per turn.
   *  While a round is live, nothing player-side may restart the run — R, or
   *  any settings swap (setters restart the attempt). A discarded attempt
   *  would be a free do-over: crashes would never have to count, and every
   *  jump could be re-flown until the number pleases. Settings still
   *  change — they take effect when the round launches. The system launch
   *  path calls `restartNow` directly; it only fires from a stopped pilot
   *  at turn start, never mid-attempt. */
  restart(go = false): void {
    const match = this.mp.getSnapshot().match;
    if (match && match.phase === 'round') return;
    this.restartNow(go);
  }

  /**
   * A new attempt always parks on the start bar until the player presses go.
   * `go` skips the wait — the dev hook and scripted pilots only.
   */
  restartNow(go = false): void {
    this.show.cancelDue();
    this.closeTheater(); // a new attempt always takes the scene back from replay
    this.endLiveFollow(); // and from a remote stream: our own view owns the scene
    // M40: the ghost re-arms at this attempt's takeoff; its old readout dies.
    this.ghost?.reset();
    this.ghostDeltaM = null;
    this.scene.setGhostView(null);
    this.scene.setGhostTrail(null);
    if (this.dailyUnfiled && this.rec && this.landing) {
      // On to the next attempt before the skis stood still: the jump itself is complete.
      const { distanceM, outcome } = this.landing;
      this.fileDaily(this.rec.finish({ distanceM, outcome }));
    }
    const roundDone = this.score !== null;
    this.jumpIndex++;
    // M36: stage advance (with its hill swap) must run BEFORE the sim is
    // built, so the new attempt starts on the next tournament hill.
    this.updateTour(roundDone);
    this.updateComp(roundDone); // the round decides about gate and wind as well
    this.dressJumper(); // a new start number
    this.takeGate();
    this.sim = this.createSim();
    this.newRecorder();
    this.parkOnBar(go);
    this.audio.reset();
    this.curr = this.sim.getState();
    this.prev = this.curr;
    this.show.end(true);
    if (!go) this.show.begin(false);
    this.acc = 0;
    this.frames = [];
    this.trailSent = 0;
    this.takeoffT = null;
    this.takeoff = null;
    this.takeoffPressed = false;
    this.earlyPressT = null;
    this.attitude.reset();
    this.followLoop.reset();
    this.weightShift = 0;
    this.gustPeak = { ms: 0, timeS: -9 };
    this.balanceNote = null;
    this.input.releaseAll();
    this.landing = null;
    this.attribution = null;
    this.score = null;
    this.drillVerdict = null;
    this.balanceMeter.reset();
    this.balanceTip = null;
    this.balanceLevelUp = false;
    this.extremeVerdict = null;
    this.newRecord = false;
    this.refreshPb();
    this.flightWindSum = 0;
    this.flightWindTicks = 0;
    this.predSmoothed = null;
    this.wasStance = false;
    this.teleLockedT = null;
    this.scene.resetVisual();
    this.syncGhostTarget();
    this.syncGate();
    this.callMe();
    this.notify();
  }

  // ── selection ─────────────────────────────────────────────────────────────

  /** Ghost band for landing-precision drills; hidden otherwise. */
  private syncGhostTarget(): void {
    const uses = this.mode === 'training' && drillById(this.drill).usesTarget;
    this.scene.setTargetMarker(uses ? this.hillDef().kM : null);
  }

  /**
   * Put the new attempt where it starts: on the bar at the top of the inrun,
   * waiting for go — the whole slide is ridden, nothing is skipped.
   */
  private parkOnBar(go: boolean): void {
    this.atStart = !go && this.controlPrefs.startBar === 'on';
    this.mpParkedMs = null;
    this.goArmed = false;
    this.light =
      this.atStart && this.gatesHere() && this.competing() && !this.eventIdle() ? newLight() : null;
    this.barWind = this.prevailing = this.light ? this.prevailingWind() : 0;
    if (this.controlPrefs.startBar === 'off') this.joinInrun();
  }

  // ── start gates and the traffic light ─────────────────────────────────────

  /** Gates exist here: not in a room, not where records are quarantined anyway. */
  private gatesHere(): boolean {
    if (this.daily) return true;
    return (
      this.gatesOn &&
      hasStartGates(this.hillDef()) &&
      this.mode !== 'sandbox' &&
      this.mode !== 'extreme' &&
      !this.balanceDrillOn() &&
      this.mp.getSnapshot().code === null
    );
  }

  /** Gate of the jump about to begin, as its round has it. */
  private takeGate(): void {
    this.barTicks = 0;
    const tour = this.tour;
    const round = tour
      ? `${tour.seed}:${tour.stageIdx}`
      : this.comp
        ? `comp:${this.comp.roundIdx}`
        : 'free';
    const { jury } = !this.gatesHere()
      ? TOP_GATE
      : this.daily
        ? { jury: this.daily.gate }
        : tour
          ? startOf(tour, tour.stageIdx, humanIdx(tour))
          : (this.comp?.gates ?? TOP_GATE);
    this.gates = { jury, request: round === this.requestFor ? this.gates.request : 0 };
    this.requestFor = round;
    this.scene.setStartGate(this.gateNow());
  }

  private gateNow(): number {
    return this.gatesHere() ? this.gates.jury + this.gates.request : 0;
  }

  /** Ask for a lower gate (competition), or choose one (everywhere else). */
  setStartRequest(gates: number): void {
    const max = this.competing() ? REQUEST_MAX : FREE_MAX;
    const next = Math.max(0, Math.min(max, Math.round(gates)));
    if (!this.atStart || this.theater || this.show.onAir || this.daily) return;
    if (!this.gatesHere() || next === this.gates.request) return;
    this.gates = { ...this.gates, request: next };
    // The run has not begun: the same attempt, from another bar.
    this.sim = this.createSim();
    this.sim.waitOnBar(this.barTicks);
    this.newRecorder();
    this.curr = this.prev = this.sim.getState();
    this.scene.setStartGate(this.gateNow());
    this.refreshPb();
    this.notify();
  }

  /** Jury, coaches, light and wind of the day in competitions; free gates elsewhere. */
  setGates(on: boolean): void {
    this.gatesOn = on;
    storePref('esj-gates', on ? 'on' : 'off');
    this.comp = null;
    if (this.tour && !this.tour.cells[0]?.[humanIdx(this.tour)]) this.tour = null;
    this.requestFor = '';
    this.restart();
  }

  /** The wind lives on while the jumper sits: move its clock, then the light. */
  private stepBar(dt: number): void {
    if (!this.light || !this.atStart) return;
    if (this.show.onAir || this.theater || this.statsOpen || this.jumperPreview) return;
    if (this.scene.introRunning) return;
    this.barTicks += Math.round(dt * TICK_HZ);
    this.sim.waitOnBar(this.barTicks);
    const now = this.slopeWind();
    const mean = now.reduce((a, v) => a + v, 0) / now.length;
    this.barWind += (mean - this.barWind) * (1 - Math.exp(-dt / 1.5));
    const hill = this.hillDef();
    const was = this.light.color;
    this.light = stepLight(
      this.light,
      Math.abs(this.barWind - this.prevailing) <= corridorMs(hill),
      // An open menu holds the green: nobody is sent off while reading.
      this.busy && this.light.color === 'green' ? 0 : dt,
    );
    if (this.light.color !== was) {
      this.scene.setStartLight(this.light.color);
      this.audio.lightEvent(this.light.color);
    }
    if (this.light.over || (this.goArmed && this.light.color === 'green')) this.go();
  }

  /**
   * Mean headwind over the slope in the coming minute. Where the air of a run blows
   * harder all along, that is the middle of the corridor: the jury waits out gusts, not
   * the weather.
   */
  private prevailingWind(): number {
    let sum = 0;
    const n = 30;
    for (let i = 0; i < n; i++) {
      this.sim.waitOnBar(i * 2 * TICK_HZ);
      const w = this.slopeWind();
      sum += w.reduce((a, v) => a + v, 0) / w.length;
    }
    this.sim.waitOnBar(this.barTicks);
    return sum / n;
  }

  /** Headwind at five places between the table and the hill size, right now. */
  private slopeWind(): number[] {
    const { poly } = this.built();
    return this.sim.sampleHillWind(poly.atS(poly.marks.hsPointS).x, 5);
  }

  private startGateView(): StartGateView | null {
    if (!this.gatesHere()) return null;
    const hill = this.hillDef();
    const { startGateSlope } = scoreParams(hill);
    const { jury, request } = this.gates;
    const byJury = startGatePoints(jury * START_GATE_M, hill.kM, startGateSlope);
    const official = this.competing();
    const middle = this.prevailing;
    const half = corridorMs(hill);
    const l = this.light;
    return {
      jury,
      request,
      max: this.daily ? 0 : official ? REQUEST_MAX : FREE_MAX,
      official: official || this.daily !== null,
      juryPoints: byJury,
      requestPoints: requestedGatePoints(request * START_GATE_M, hill.kM, startGateSlope),
      reachM: requestReachM(hill),
      wind: this.atStart ? this.slopeWind() : [],
      corridor: [middle - half, middle + half],
      light: l && {
        color: l.color,
        leftS: l.color === 'green' && !this.busy ? Math.max(0, LIGHT.greenS - l.ageS) : null,
      },
      armed: this.goArmed,
    };
  }

  /**
   * Seconds until a parked multiplayer pilot is sent off by itself; null when
   * no clock runs (not parked, or the room is not waiting for this pilot).
   */
  private mpAutoGoS(now: number): number | null {
    const mp = this.mp.getSnapshot();
    const myTurn = mp.code !== null && mp.match?.phase === 'round' && mp.match.turnId === mp.youId;
    if (!this.atStart || !myTurn) {
      this.mpParkedMs = null;
      return null;
    }
    this.mpParkedMs ??= now;
    return Math.max(0, MP_AUTO_GO_S - (now - this.mpParkedMs) / 1000);
  }

  /**
   * Scripted pilots only (startBar 'off'): step the deterministic inrun ahead
   * and join the slide ~3.5 s before the gate. Same simulation, same physics.
   * The window must comfortably exceed the 0.9 s charge time; joining tighter
   * turns every jump into an uncharged 35 %-impulse hop.
   */
  private joinInrun(leadS = 3.5): void {
    const edgeS = this.built().poly.marks.tableEdgeS;
    const lead = this.profile().takeoff.idealLeadM;
    // Phase 7 parity fix: the skipped approach is ridden in the crouch, exactly
    // like the headless runner (calibration, bots, tournament field) does from
    // tick 0. Skipping it upright cost the human 0.34–0.47 m/s of exit speed
    // against every AI rival. Recorded, so replays and server re-sim agree.
    const crouch: PlayerCommand = { crouch: true };
    this.rec?.command(this.sim.tick, crouch);
    this.sim.pushCommand(this.sim.tick, crouch);
    for (let i = 0; i < 240 * 10; i++) {
      const s = this.sim.getState();
      if (s.phase !== 'inrun') break;
      if ((edgeS - lead - s.trackS) / Math.max(s.speed, 1) <= leadS) break;
      this.sim.step(1);
      this.rec?.tick(this.sim.getState()); // replay includes the joined approach
      this.sim.drainEvents();
    }
  }

  /** Gate marks the profile's ideal release point — retune on profile switch. */
  private gateLeadM: number | null = null;
  private syncGate(): void {
    const lead = this.profile().takeoff.idealLeadM;
    if (lead === this.gateLeadM) return;
    this.gateLeadM = lead;
    this.scene.setTakeoffGate(lead);
  }

  setHill(id: string): void {
    if (this.daily) return; // the day has settled it
    // M39: generated hills fly the sandbox only — record boards, tournaments,
    // career and multiplayer stay on curated catalog hills (the mp server
    // structurally refuses unknown ids on resim, so nothing else could rank them).
    if (parseProcSeed(id) !== null && this.mode !== 'sandbox') return;
    if (this.ghost && id !== this.hillId) {
      // A hill swap invalidates a ghost (its coordinates ARE hill geometry):
      // quietly off, the panel honestly shows "no ghost armed" afterwards.
      this.ghost = null;
      this.ghostDeltaM = null;
    }
    if (id !== this.hillId) {
      this.comp = null; // the rivals jumped on the other hill
      if (this.mode === 'team') this.tour = null;
    }
    this.hillId = id;
    this.scene.setHill(this.built());
    // 'auto' weather is per-hill identity — restage after the swap.
    this.scene.applyWeather(this.weatherSpec());
    this.refreshChallenge();
    this.restart();
    if (parseProcSeed(id) === null) this.mp.fetchRecords(id); // M34 (no-op while offline)
  }

  // ── M39 procedural hills (sandbox seed panel) ─────────────────────────────

  setProcSeed(raw: number): void {
    this.procSeed = clampSeedInput(raw);
    this.saveProcSeed();
    this.notify();
  }

  /** Deterministic seed wheel — no Math.random, reproducible UI. */
  rollProcSeed(): void {
    this.procSeed = nextSeedRoll(this.procSeed);
    this.saveProcSeed();
    this.notify();
  }

  flyProcedural(): void {
    this.setHill(`${PROC_ID_PREFIX}${this.procSeed}`);
  }

  private saveProcSeed(): void {
    storePref('esj-proc-seed', String(this.procSeed));
  }

  // ── M40 ghost opponents ──────────────────────────────────────────────────

  /** Why ghosts are unavailable right now (null = allowed). */
  private ghostBlockReason(): string | null {
    if (!GHOST_MODES.includes(this.mode))
      return t('Ghosts fly in Quick, Training, Extreme or Sandbox — competition modes stay clean.');
    if (this.mp.getSnapshot().code)
      return t('A live multiplayer room flies clean — leave the room to race ghosts.');
    return null;
  }

  /** Arm a recorded flight as this run's ghost, or refuse it honestly. */
  setGhost(file: ReplayFile): void {
    const block =
      this.ghostBlockReason() ??
      (this.theater ? t('Close the theater first — or use "fly against" on its controls.') : null);
    if (block) {
      this.ghostError = block;
      this.notify();
      return;
    }
    const reason = ghostRejectReason(file, this.hillId, TICK_HZ);
    if (reason) {
      this.ghostError = reason;
      this.notify();
      return;
    }
    this.ghost = new GhostRunner(file, ghostInfo(file)!);
    this.ghostError = null;
    this.ghostDeltaM = null;
    this.notify();
  }

  ghostFromLast(): void {
    if (!this.lastReplay) {
      this.ghostError = t('No recorded jump yet — land a jump first, then race it.');
      this.notify();
      return;
    }
    this.setGhost(this.lastReplay);
  }

  /** Theater's "fly against": stage the replay as a ghost, back to a live run. */
  ghostFromTheater(): void {
    const file = this.theater?.file;
    if (!file) return;
    const reason = this.ghostBlockReason() ?? ghostRejectReason(file, this.hillId, TICK_HZ);
    if (reason) {
      this.ghostError = reason;
      this.notify();
      return;
    }
    this.ghost = new GhostRunner(file, ghostInfo(file)!);
    this.ghostError = null;
    this.ghostDeltaM = null;
    this.closeTheater();
    this.restartNow();
  }

  /** Ghost from raw .esjreplay text (UI file open / drop; E2E through the
   *  production decode path). Decode failures say so honestly. */
  ghostLoadJson(json: string): void {
    if (isSharedJump(json)) {
      this.takeFriend(json);
      return;
    }
    try {
      this.setGhost(decodeReplay(json));
    } catch (e) {
      this.ghostError = e instanceof Error ? e.message : String(e);
      this.notify();
    }
  }

  clearGhost(): void {
    this.ghost = null;
    this.ghostError = null;
    this.ghostDeltaM = null;
    this.scene.setGhostView(null);
    this.scene.setGhostTrail(null);
    this.notify();
  }

  /** Phase 7 control scheme options (persisted; input layer only). */
  setControls(patch: Partial<ControlPrefs>): void {
    this.controlPrefs = { ...this.controlPrefs, ...patch };
    writeControlPrefs(safeStorage(), this.controlPrefs);
    this.input.setTakeoffScheme(this.controlPrefs.takeoff);
    if (this.controlPrefs.startBar === 'off' && this.atStart) this.go();
    this.notify();
  }

  setProfile(id: ProfileId): void {
    if (this.daily) return; // the day has settled it
    if (id !== this.profileId) this.comp = null; // the rivals flew by the other physics
    this.profileId = id;
    storePref('esj-physics', id);
    if (this.drill === 'balance' && this.profile().balance === undefined) this.drill = 'takeoff-k';
    this.careerEventClean = false; // M37: a mid-weekend tuning swap tags the weekend
    this.refreshChallenge();
    this.restart();
  }

  setMode(mode: GameMode): void {
    // A room has its own conditions; the challenge waits until one has left it.
    if (mode === 'daily' && this.mp.getSnapshot().code !== null) return;
    if (this.daily) this.leaveDaily();
    this.mode = mode;
    if (mode === 'daily') this.enterDaily(this.dailyWanted ?? dateOf(new Date()));
    this.dailyWanted = null;
    this.drillVerdict = null;
    this.drillStreak = 0;
    this.extremeVerdict = null;
    this.tour = null; // a mode switch starts fresh framing (M36/M37)
    if (this.seasonNight) {
      // The evening belonged to that event, not to whatever comes next.
      this.seasonNight = false;
      this.scene.applyWeather(this.weatherSpec());
    }
    this.careerEvent = null; // an undecided career weekend is abandoned, not booked
    this.careerEventClean = true;
    // Extreme mode flies the ladder — jump onto it if the current hill isn't one.
    if (mode === 'extreme' && !isExtremeLadderHill(this.hillDef())) {
      const first = extremeLadder(Object.values(HILL_CATALOG))[0];
      if (first) {
        this.hillId = first.id;
        this.scene.setHill(this.built());
        this.scene.applyWeather(this.weatherSpec());
      }
    }
    this.enterBalanceDrill();
    // M39: generated hills belong to sandbox — leaving sandbox parks you on
    // the safest catalog hill instead of carrying fiction into ranked play.
    if (mode !== 'sandbox' && parseProcSeed(this.hillId) !== null) {
      this.hillId = 'rookie-valley';
      this.scene.setHill(this.built());
      this.scene.applyWeather(this.weatherSpec());
    }
    // M40: ranking modes never fly a ghost — it drops off with the mode.
    if (!GHOST_MODES.includes(mode)) {
      this.ghost = null;
      this.ghostDeltaM = null;
      this.scene.setGhostView(null);
      this.scene.setGhostTrail(null);
    }
    this.refreshChallenge();
    this.restart();
  }

  /** Recompute the legend bar for the live hill+profile (extreme mode only). */
  private refreshChallenge(): void {
    this.extremeChallenge =
      this.mode === 'extreme' ? challengeFor(this.hillDef(), this.profileId) : null;
    this.extremeVerdict = null;
  }

  /** Sandbox knob change: clamp, persist, take effect on the next run. */
  setSandbox(patch: Partial<Record<SandboxKey, number>>): void {
    this.sandboxParams = mergeSandbox(this.sandboxParams, patch);
    saveSandboxParams(this.sandboxParams);
    if (this.mode === 'sandbox')
      this.restart(); // apply immediately while playing
    else this.notify();
  }

  /** Interface language (persisted); everything on screen follows at once. */
  setLanguage(lang: Lang): void {
    setLang(lang);
    const ch = this.extremeChallenge;
    if (ch) this.extremeChallenge = { ...ch, label: challengeLabel(ch.rivalName, ch.targetM) };
    this.notify();
  }

  /**
   * The balance drill changes the wind and presses the takeoff itself, so it only
   * exists in Training, on a profile with balance, and never in a room: the server
   * re-simulates every match jump on the hill's own wind.
   */
  private balanceDrillOn(): boolean {
    return (
      this.mode === 'training' &&
      this.drill === 'balance' &&
      this.profile().balance !== undefined &&
      this.mp.getSnapshot().code === null
    );
  }

  /** The drill starts on a hill long enough to balance on; any hill may follow. */
  private enterBalanceDrill(): void {
    if (!this.balanceDrillOn()) return;
    const c = this.hillDef().category;
    if (c === 'flying' || c === 'extreme') return;
    this.hillId = BALANCE_DRILL_HILL;
    this.scene.setHill(this.built());
    this.scene.applyWeather(this.weatherSpec());
  }

  /** Wind level of the balance drill (0-based, persisted). */
  setBalanceLevel(level: number): void {
    this.storeBalanceLevel(clampLevel(level));
    this.drillStreak = 0;
    this.restart();
  }

  private storeBalanceLevel(level: number): void {
    this.balanceLevel = level;
    try {
      writeBalanceLevel(safeStorage(), level);
    } catch {
      /* private mode */
    }
  }

  setDrill(id: DrillId): void {
    this.drill = id;
    this.enterBalanceDrill();
    this.drillVerdict = null;
    this.drillStreak = 0;
    this.restart();
  }

  /**
   * M36 tournament round machine, M37 career weekend machine. Your turn is a
   * bib slot in the field: the rivals ahead of you have already jumped when
   * your turn starts, the ones behind are revealed when your jump lands. R
   * after a scored stage moves the event on (and swaps the hill before the
   * next sim is built); after elimination or the FINAL it starts a fresh
   * event — in career mode the NEXT WEEKEND of the season (booked results
   * decide which). Mid-attempt R keeps the solo convention: it retries.
   */
  private updateTour(roundDone: boolean): void {
    if (!EVENT_MODES.includes(this.mode)) {
      this.tour = null;
      this.careerEvent = null;
      this.careerEventClean = true;
      if (this.seasonNight) {
        this.seasonNight = false;
        this.scene.applyWeather(this.weatherSpec());
      }
      return;
    }
    const next = () =>
      this.mode === 'career'
        ? this.newCareerTour()
        : this.mode === 'season'
          ? this.newSeasonTour()
          : this.mode === 'team'
            ? this.newTeamTour()
            : this.mode === 'champ'
              ? this.newChampTour()
              : this.newTour();
    const t = this.tour;
    if (!t) {
      this.tour = next();
      this.passGroups();
      return;
    }
    if (t.phase !== 'playing') {
      if (roundDone || this.eventIdle()) {
        this.tour = next(); // R on the decided board
        this.passGroups();
      }
      return; // before that R, the FINAL/elimination board stands
    }
    const you = humanIdx(t);
    // Retry the same stage, unless it was somebody else's group.
    if (you === NOBODY ? !this.groupSeen : !roundDone || !t.cells[t.stageIdx]?.[you]) return;
    advanceStage(t);
    this.groupSeen = false;
    this.passGroups();
    this.flyHill(stageHillId(t));
    this.askGhosts(stageHillId(t));
  }

  // ── daily challenge ──────────────────────────────────────────────────────

  private daily: Daily | null = null;
  private book: DailyBook = decodeBook(readPref(DAILY_KEY));
  /** What the player had set before the challenge fixed it. */
  private beforeDaily: {
    hillId: string;
    profileId: ProfileId;
    assist: AssistLevel;
    weather: 'auto' | WeatherId;
  } | null = null;
  private dailyNote: DailyView['note'] = null;
  /** The jump on the snow has no recording in the book yet. */
  private dailyUnfiled = false;

  private storeBook(b: DailyBook): void {
    if (b === this.book) return;
    this.book = b;
    storePref(DAILY_KEY, encodeBook(b, dateOf(new Date())));
  }

  /** Hill, wind, physics and weather are those of the day. */
  private enterDaily(date: string): void {
    this.beforeDaily ??= {
      hillId: this.hillId,
      profileId: this.profileId,
      assist: this.assist,
      weather: this.weatherPref,
    };
    this.daily = dailyFor(date);
    this.profileId = 'sport';
    this.assist = 'off';
    this.weatherPref = this.daily.weather;
    this.hillId = this.daily.hillId;
    this.clearGhost();
    this.scene.setHill(this.built());
    this.scene.applyWeather(this.weatherSpec());
  }

  private leaveDaily(): void {
    const was = this.beforeDaily;
    this.daily = null;
    this.beforeDaily = null;
    this.dailyNote = null;
    if (!was) return;
    this.profileId = was.profileId;
    this.assist = was.assist;
    this.weatherPref = was.weather;
    this.hillId = was.hillId;
    this.scene.setHill(this.built());
    this.scene.applyWeather(this.weatherSpec());
  }

  /** Open the challenge of a day; today's when the date makes no sense. */
  openDaily(date: string | null = null): void {
    const today = dateOf(new Date());
    // A friend further east may already be in tomorrow.
    const ok = isDate(date) && date <= dateAfter(today, 1);
    const wanted = ok ? date : today;
    if (this.mode === 'daily' && this.daily?.date === wanted) return;
    this.dailyWanted = wanted;
    this.setMode('daily');
  }
  private dailyWanted: string | null = null;

  /** The recording of the attempt just finished, or cut short by going on. */
  private fileDaily(file: ReplayFile | null): void {
    if (!this.daily || !this.dailyUnfiled || !file) return;
    this.dailyUnfiled = false;
    this.storeBook(attachBest(this.book, this.daily.date, shareJump(this.daily.date, file)));
  }

  /** A friend's file: fly it again, and show their day with the result in the table. */
  takeFriend(json: string): void {
    const c = checkShared(json);
    if (!c.ok) {
      this.openDaily(this.daily?.date ?? null);
      this.dailyNote = {
        good: false,
        text:
          c.reason === 'foreign'
            ? t('This is not a result of the daily challenge.')
            : t('This jump was not flown under the conditions of its day.'),
      };
      this.notify();
      return;
    }
    const name = cleanName(c.file.header.player).trim() || t('A friend');
    const nation = c.file.header.nation ?? '';
    this.storeBook(addFriend(this.book, c.date, { ...c.jump, name, nation, shared: json }));
    this.openDaily(c.date);
    this.dailyNote = {
      good: true,
      text: t('{name}: {m} m, {pts} pts. Flown again and confirmed.', {
        name,
        m: fx(c.jump.distanceM, 1),
        pts: fx(c.jump.points, 1),
      }),
    };
    this.notify();
  }

  /** Fly against a friend's jump of the day, or one's own best. */
  raceDaily(who: number | 'me'): void {
    if (!this.daily) return;
    const d = dayOf(this.book, this.daily.date);
    const json = who === 'me' ? d.best : d.friends[who]?.shared;
    const c = json ? checkShared(json) : null;
    if (c?.ok) this.setGhost(c.file);
  }

  /** The best jump of the day as a file for friends. */
  dailyFile(): { name: string; json: string } | null {
    if (!this.daily) return null;
    const json = dayOf(this.book, this.daily.date).best;
    return json ? { name: `esj-${this.daily.date}.esjday`, json } : null;
  }

  /** A few words to go with it. */
  dailyMessage(): string | null {
    const best = this.daily && bestOf(dayOf(this.book, this.daily.date));
    if (!this.daily || !best) return null;
    const { protocol, hostname, origin, pathname } = window.location;
    const reachable = protocol === 'https:' && hostname !== 'localhost';
    return [
      t('Extreme Ski Jumping, daily challenge {date}', { date: this.dateText(this.daily.date) }),
      `${this.hillDef().name}: ${fx(best.distanceM, 1)} m, ${t('{pts} pts', { pts: fx(best.points, 1) })}`,
      ...(reachable ? [`${origin}${pathname}?daily=${this.daily.date}`] : []),
    ].join('\n');
  }

  private dateText(date: string): string {
    return new Intl.DateTimeFormat(getLang(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(`${date}T00:00:00Z`),
    );
  }

  private dailyView(): DailyView | null {
    if (!this.daily) return null;
    const { date } = this.daily;
    const today = dateOf(new Date());
    const d = dayOf(this.book, date);
    const best = bestOf(d);
    const me = this.me();
    const table: DailyView['table'] = d.friends.map((f, i) => ({
      name: f.name,
      nation: f.nation,
      distanceM: f.distanceM,
      points: f.points,
      isMe: false,
      race: f.shared ? i : null,
    }));
    if (best)
      table.push({
        name: me.name || t('YOU'),
        nation: me.nation,
        distanceM: best.distanceM,
        points: best.points,
        isMe: true,
        race: d.best ? 'me' : null,
      });
    table.sort((a, b) => b.points - a.points);
    return {
      date,
      dateText: this.dateText(date),
      isToday: date === today,
      gate: this.daily.gate,
      left: attemptsLeft(d),
      attempts: d.attempts.map((a) => a && { ...a, isBest: a === best }),
      table,
      streak: streak(this.book, today),
      calendar: Array.from({ length: 14 }, (_, i) => {
        const on = dateAfter(today, i - 13);
        return {
          date: on,
          points: bestOf(dayOf(this.book, on))?.points ?? null,
          shown: on === date,
        };
      }),
      canShare: d.best !== null,
      note: this.dailyNote,
    };
  }

  /** Wind and judges of the jump about to begin. */
  private windSeed(): number {
    return this.daily?.windSeed ?? 1000 + this.jumpIndex;
  }
  private judgeSeed(): number {
    return this.daily?.judgeSeed ?? 2000 + this.jumpIndex;
  }

  // ── team events and championships ─────────────────────────────────────────

  private team: TeamPrefs = readTeamPrefs(readPref('esj-team'));
  private champ: ChampState | null = null;
  private champRead = false;
  private champId: ChampId = 'flying';
  private champHill = FLYING_HILLS[0]!;
  /** The group on the board has been watched to its end. */
  private groupSeen = false;
  /** The viewer has skipped a group: go on to the player's next turn. */
  private hurry = false;

  /** Decided, and the player was not even jumping: the bar has nothing to offer. */
  private eventIdle(): boolean {
    const t = this.tour;
    return t !== null && t.phase !== 'playing' && this.score === null;
  }

  /** Groups without the player that nobody wants to watch are jumped off the air. */
  private passGroups(): void {
    const t = this.tour;
    if (!t?.teams) return;
    while (
      t.phase === 'playing' &&
      humanIdx(t) === NOBODY &&
      (this.hurry || this.show.level === 'off')
    ) {
      closeStage(t);
      advanceStage(t);
    }
    if (t.phase !== 'playing' || humanIdx(t) !== NOBODY) this.hurry = false;
    this.bookChamp();
  }

  /** The broadcast is over. Of somebody else's group: on to the next one. */
  private afterShow(skipped: boolean): void {
    const t = this.tour;
    if (!t?.teams || humanIdx(t) !== NOBODY || t.phase !== 'playing') {
      this.callMe();
      return;
    }
    this.hurry = skipped;
    closeStage(t);
    if (t.phase !== 'playing') {
      this.bookChamp();
      this.notify();
      return;
    }
    this.groupSeen = true;
    this.restartNow();
  }

  /** Nation of the player's team: the one chosen, else the jumper's own. */
  private teamNation(): string {
    const own = this.me().nation;
    return this.team.nation || own || (getLang() === 'cs' ? 'CZE' : 'NOR');
  }

  setTeam(patch: Partial<TeamPrefs>): void {
    if (this.champSettled()) return;
    this.team = { ...this.team, ...patch };
    storePref('esj-team', JSON.stringify(this.team));
    this.dropEvent();
  }

  /** Which championship, and on which hill the flying one is held. */
  setChamp(id: string, hillId?: string): void {
    if (this.champSettled()) return;
    if (isChampId(id)) this.champId = id;
    if (hillId && FLYING_HILLS.includes(hillId)) this.champHill = hillId;
    this.champ = null;
    this.dropEvent();
  }

  /** Throw the championship away and begin a new one. */
  resetChamp(): void {
    this.champ = null;
    storePref(CHAMP_KEY, '');
    this.dropEvent();
  }

  /** The event under way ends here and another one is drawn up. */
  private dropEvent(): void {
    this.tour = null;
    if (this.champ && this.champ.results.length === 0) this.champ = null;
    this.show.skipAll();
    this.restart();
  }

  private champSettled(): boolean {
    return this.mode === 'champ' && !!this.champ?.results.length && !champOver(this.champ);
  }

  private newTeamTour(): TourState {
    const me = this.me();
    return startTeamEvent(120_000 + this.jumpIndex * 7919, this.difficulty, this.profileId, {
      kind: this.team.kind,
      nation: this.teamNation(),
      role: this.team.role,
      me: { athleteId: this.jumper.pick, women: me.women },
      hillId: this.hillId,
      gates: this.gatesOn,
    });
  }

  private newChampTour(): TourState {
    if (!this.champRead) {
      this.champRead = true;
      this.champ = decodeChamp(readPref(CHAMP_KEY));
      if (this.champ) {
        this.champId = this.champ.id;
        this.champHill = this.champ.hillId;
      }
    }
    if (!this.champ || champOver(this.champ))
      this.champ = startChamp({
        id: this.champId,
        seed: Date.now() >>> 1,
        hillId: this.champHill,
        women: this.me().women,
        pick: this.jumper.pick,
        nation: this.teamNation(),
        role: this.team.role,
        difficulty: this.difficulty,
      });
    else if (this.champ.results.length > 0) this.becomeAgain(this.champ);
    const tour = startChampEvent(this.champ, this.profileId, this.gatesOn);
    this.seasonNight = nextChampEvent(this.champ)!.night === true;
    this.flyHill(stageHillId(tour));
    this.scene.applyWeather(this.weatherSpec());
    return tour;
  }

  /** A season or a championship is jumped to its end by the one who began it. */
  private becomeAgain(began: { pick: string | null; women: boolean }): void {
    if (this.jumper.pick === began.pick && this.me().women === began.women) return;
    this.jumper = { ...this.jumper, pick: began.pick, women: began.women };
    storePref(JUMPER_KEY, encodeJumper(this.jumper));
    this.dressJumper();
    this.refreshPb();
  }

  private bookChamp(): void {
    if (this.mode !== 'champ' || !this.champ || !this.tour || this.tour.phase === 'playing') return;
    if (this.booked === this.tour.seed) return;
    this.booked = this.tour.seed;
    if (bookChampEvent(this.champ, this.tour, this.me().nation || this.teamNation()))
      storePref(CHAMP_KEY, encodeChamp(this.champ));
  }
  private booked = 0;

  private podium(): PodiumView | null {
    const t = this.tour;
    if (!t || t.phase === 'playing' || this.show.onAir || this.show.unseen.size > 0) return null;
    // Out in a qualification there is no result to wait for.
    if (t.phase === 'eliminated' && this.mode !== 'champ' && !t.teams) return null;
    if (this.podiumFor?.tour !== t) {
      this.podiumFor = { tour: t, view: podiumView(t, this.naming()) };
      this.audio.fanfare(this.podiumFor.view.myPlace <= 3);
    }
    return this.podiumFor.view;
  }
  private podiumFor: { tour: TourState; view: PodiumView } | null = null;

  /** M38: entering an event stage is the deliberate act that asks the history
   *  server for this hill's verified jumps (ghost guests). `browseRecords`
   *  opens a read-only socket if none exists — same lazy-intent spirit as the
   *  M34 records panel; a dead server degrades to the honest offline note,
   *  never to invented opponents. */
  private askGhosts(hillId: string): void {
    this.mp.browseRecords(hillId);
  }

  /** Verified-jump guests loaded for one hill (empty until the server answers). */
  private ghostsFor(hillId: string): GhostEntry[] {
    return ghostEntries(this.mp.getSnapshot().hillTops[hillId]);
  }

  /** Fresh event on a new seed — every tournament draws its own field order. */
  private newTour(): TourState {
    const t = startTournament(90000 + this.jumpIndex * 7919, this.difficulty, this.profileId, {
      field: this.fieldKind(),
      taken: this.jumper.pick,
      gates: this.gatesOn,
    });
    this.flyHill(stageHillId(t));
    this.askGhosts(stageHillId(t));
    return t;
  }

  /** Men or women, by the jumper on the hill. */
  private fieldKind(): Exclude<FieldKind, 'classic'> {
    return this.me().women ? 'women' : 'men';
  }

  /** Swap the flown hill in place (called inside restart paths — no restart). */
  private flyHill(id: string): void {
    if (this.hillId === id) return;
    this.hillId = id;
    this.scene.setHill(this.built());
    this.scene.applyWeather(this.weatherSpec());
    this.refreshChallenge();
  }

  // ── M37 career ────────────────────────────────────────────────────────────

  /** Persist the profile; failure keeps the season in memory, honestly flagged. */
  private saveCareer(): void {
    this.careerSaved = storePref(CAREER_STORAGE_KEY, encodeCareer(this.career));
  }

  /** Start a brand-new profile. Career data is private, mutable, disposable
   *  (ADR-0015) — but the wipe is an explicit button, never automatic. */
  resetCareer(): void {
    this.career = readCareerStore(true);
    this.career.field = this.fieldKind();
    this.careerEvent = null;
    this.careerEventClean = true;
    if (this.mode === 'career') this.tour = null;
    this.saveCareer();
    this.restart();
  }

  /** A career weekend event: seed AND field come from the profile — the
   *  division IS the difficulty; the selector cannot touch it. */
  private newCareerTour(): TourState {
    const ev = currentEvent(this.career);
    this.careerEvent = ev;
    this.careerEventClean = true;
    const t = startTournament(ev.seed, DIVISIONS[ev.divisionIdx]!.tier, this.profileId, {
      field: fieldOf(this.career),
      taken: this.jumper.pick,
      gates: this.gatesOn,
    });
    this.flyHill(stageHillId(t));
    this.askGhosts(stageHillId(t));
    return t;
  }

  /** Book the weekend the MOMENT its event decides (final or DNQ): a true
   *  finish cannot be escaped by switching modes afterwards. The decided
   *  board keeps showing until R moves the season on. */
  private bookCareerWeekend(): void {
    if (this.mode !== 'career' || !this.careerEvent || !this.tour) return;
    if (this.tour.phase === 'playing') return;
    const w = weekendResult(this.careerEvent, this.tour, {
      profileId: this.profileId,
      assist: this.assist,
      mixed: !this.careerEventClean,
      // M38: compare the qualification jump against the guests actually shown
      // on the qual hill at the booking instant (null = none loaded — then
      // the weekend honestly records "not compared", never a lucky guess).
      ghostBestPoints: ghostBestPoints(this.ghostsFor(FOUR_HILLS.stageHills[0]!)),
    });
    if (bookWeekend(this.career, w)) {
      this.careerEvent = null; // this event is history now — one booking per weekend
      this.saveCareer();
    }
  }

  /** One decision of the jury for a whole round of the small meets. */
  private roundGates(round: number): StartGates {
    if (!this.gatesHere()) return TOP_GATE;
    const hill = this.hillDef();
    const seed = 31_000 + (this.jumpIndex + round * 991) * 7919;
    return { jury: new Jury(hill, forejumpersM(hill, this.profileId, seed)).now, request: 0 };
  }

  /** Name of a competitor as this player wants to read it. */
  private rivalName(r: { name: string; athleteId?: string }): string {
    return (r.athleteId && this.names[r.athleteId]) || r.name;
  }

  /** Pure board snapshot for the HUD, recomputed from state on each notify. */
  private tourView(): TourView | null {
    const tour = this.tour;
    if (!tour) return null;
    const hill = stageHillId(tour);
    return tourView(tour, {
      unseen: this.show.unseen,
      names: this.naming(),
      hillName: this.hillDef().name,
      ghosts: this.ghostsFor(hill),
      ghostsKnown: this.mp.getSnapshot().hillTops[hill] !== undefined,
    });
  }

  /**
   * Meet/competition round machine. Rivals jump before the player (their
   * results freeze); pressing R after a finished round advances the round —
   * pressing R mid-round retries it against the same rivals. A decided final
   * resets the whole competition. Rival fields are deterministic per
   * hill+profile+jumpIndex+round.
   */
  private updateComp(roundDone: boolean): void {
    if (this.mode !== 'meet' && this.mode !== 'comp') {
      this.comp = null;
      return;
    }
    const rounds = this.mode === 'comp' ? 2 : 1;
    const hill = this.hillDef();
    const cur = this.comp;
    if (cur && cur.rounds === rounds) {
      const jumped = cur.playerPts[cur.roundIdx] !== null;
      if (!roundDone && !jumped) return; // retry the current round, rivals stand
      if (roundDone && jumped && cur.roundIdx + 1 < rounds) {
        cur.roundIdx += 1;
        cur.fields[cur.roundIdx] = jumpRound(
          hill,
          this.profileId,
          this.jumpIndex,
          cur.roundIdx,
          this.difficulty,
          cur.bots,
          (cur.gates = this.roundGates(cur.roundIdx)),
        );
        return;
      }
    }
    const bots = meetField(this.fieldKind(), this.jumper.pick);
    this.comp = newMeetState(rounds, bots);
    this.comp.gates = this.roundGates(0);
    this.comp.fields[0] = jumpRound(
      hill,
      this.profileId,
      this.jumpIndex,
      0,
      this.difficulty,
      bots,
      this.comp.gates,
    );
  }

  /** What pressing R does right now, naming the LIVE key (M42). */
  private retryHint(): string {
    return retryHint({
      mode: this.mode,
      key: this.keyName(this.eventIdle() ? 'crouch' : 'restart'),
      scored: this.score !== null,
      tour: this.tour,
      season: this.season,
      career: this.career,
      comp: this.comp,
      champLeft:
        this.mode === 'champ' && this.champ
          ? champEvents(this.champ).length - this.champ.results.length
          : null,
    });
  }

  setQuality(tier: QualityTier): void {
    if (this.auto) {
      // The player has decided: nothing is adjusted behind their back any more.
      this.auto = null;
      this.tweaks = { ...this.tweaks, renderScale: 'auto' };
    }
    this.quality = tier;
    this.applyGraphics();
    this.persistGraphics();
    this.notify();
  }

  /** M41: one granular override ('auto' returns it to the tier preset).
   *  Invalid keys or values are refused silently by design: the production
   *  callers are selects whose options are the valid set; E2E asserts the
   *  applied effect through the probe, not the argument plumbing. */
  setGraphicsTweak(key: string, value: string): void {
    if (!isTweakKey(key) || !isTweakValue(key, value)) return;
    this.tweaks = { ...this.tweaks, [key]: value } as GraphicsTweaks;
    this.applyGraphics();
    this.persistGraphics();
    this.notify();
  }

  private applyGraphics(): void {
    this.scene.setGraphics(resolveGraphics(this.quality, this.tweaks).settings);
  }

  private persistGraphics(): void {
    storePref('esj-quality', this.quality);
    storePref('esj-graphics', encodeTweaks(this.tweaks));
  }

  // ── M42 input remapping ──────────────────────────────────────────────────

  /** Re-point one action. Returns null on success or the verbatim refusal
   *  (conflict/reservation) for the UI to show — the map NEVER steals a key
   *  an action already owns (M42 honesty rule). */
  setBinding(action: string, code: string): string | null {
    if (!isBindAction(action)) return t('unknown control {action}', { action });
    const res = withBinding(this.bindings, action, code);
    if (res.error) return res.error;
    this.bindings = res.map;
    this.input.setBindings(this.bindings);
    this.notify();
    storePref('esj-keys', encodeBindings(this.bindings));
    return null;
  }

  resetBindings(): void {
    this.bindings = decodeBindings(null);
    this.input.setBindings(this.bindings);
    this.notify();
    dropPref('esj-keys');
  }

  /** Pause the game keyboard while the Controls panel captures a key. */
  beginRemapCapture(): void {
    this.input.setCapture(true);
  }

  endRemapCapture(): void {
    this.input.setCapture(false);
  }

  /** Flight steering device (M17): keyboard keys, pointer-follow, pointer-drag. */

  setFlightControl(mode: FlightControlMode): void {
    this.flightControl = mode;
    this.pointerVel.reset();
    this.pointerPrevY = null;
    this.followLoop.reset();
    // M18: steering on the pointer pairs with the chase camera — attitude
    // response is visible from behind, the side view reads as nothing moving.
    if ((mode === 'follow' || mode === 'drag') && this.cameraMode === 'side')
      this.cameraMode = 'chase';
    this.attitude.reset();
    storePref('esj-flight-control', mode);
    this.notify();
  }

  private onPointerMove = (e: PointerEvent): void => {
    this.pointerNy = e.clientY / Math.max(1, window.innerHeight);
    if (this.pointerPrevY !== null)
      this.pointerVel.addMove(this.pointerPrevY - e.clientY, e.timeStamp);
    this.pointerPrevY = e.clientY;
  };

  /** Keys or mouse for the balance profiles (persisted; input layer only). */
  setBalanceControl(c: BalanceControl): void {
    this.balanceControl = c;
    this.weightShift = 0;
    storePref('esj-balance-control', c);
    this.notify();
  }

  /**
   * Difficulty axis 1 (M20): rival field strength. The rivals ARE the axis,
   * so switching regenerates the field — an in-progress competition restarts
   * rather than mixing rounds decided against different opponents.
   */

  setDifficulty(tier: DifficultyTier): void {
    this.difficulty = tier;
    storePref('esj-difficulty', tier);
    this.comp = null;
    this.tour = null; // M36: the field IS the tournament — a new field, a new event
    if (this.season && this.season.results.length === 0) this.season = null;
    if (this.champ && this.champ.results.length === 0) this.champ = null;
    this.careerEvent = null; // M37: same convention — abandon the undecided weekend
    this.careerEventClean = true;
    this.restart();
  }

  /**
   * Difficulty axis 2 (M20): player assist — the sim's own disturbance/damping
   * help (sim assistFactors), never hidden physics. The new sim takes it at
   * creation, so switching restarts the run; records stay honest by tagging.
   */

  setAssist(level: AssistLevel): void {
    if (this.daily) return; // the day has settled it
    this.assist = level;
    this.careerEventClean = false; // M37: a mid-weekend assist swap tags the weekend
    storePref('esj-assist', level);
    this.restart();
  }

  // ── Weather & time-of-day (M26) ───────────────────────────────────────────

  /** The condition actually on screen ('auto' resolves per hill identity). */
  /** Light and sky in force: on 'auto' a fictional place brings its own. */
  private weatherSpec(): WeatherSpec {
    const shown = this.sceneHill === null ? this.hillDef() : this.builtFor(this.sceneHill).def;
    const own = themeOf(shown.theme).sky;
    return this.weatherPref === 'auto' && own ? own : WEATHERS[this.weatherId()];
  }

  weatherId(): WeatherId {
    if (this.weatherPref !== 'auto') return this.weatherPref;
    // Evening competitions of the season are jumped under floodlights.
    return this.seasonNight ? 'night' : weatherForAuto(this.hillId);
  }

  setWeather(v: string): void {
    if (this.daily) return; // the day has settled it
    if (v !== 'auto' && !isWeatherId(v)) return;
    this.weatherPref = v;
    storePref('esj-weather', v);
    this.scene.applyWeather(this.weatherSpec());
    this.notify();
  }

  cycleCamera(): void {
    this.show.takeCamera();
    const i = CAMERA_MODES.indexOf(this.cameraMode);
    this.cameraMode = CAMERA_MODES[(i + 1) % CAMERA_MODES.length]!;
    storePref('esj-camera', this.cameraMode);
    this.notify();
  }

  setCamera(index: number): void {
    const mode = CAMERA_MODES[index];
    if (mode) {
      this.show.takeCamera();
      this.cameraMode = mode;
      storePref('esj-camera', mode);
      this.notify();
    }
  }

  toggleOverlay(): void {
    this.overlayOn = !this.overlayOn;
    this.notify();
  }

  /** Record book (M21): honest aggregates over the local jump archive. */
  toggleStats(): void {
    if (this.show.running) return; // the screen belongs to the broadcast
    this.statsOpen = !this.statsOpen;
    this.notify();
  }

  /** Hill choices. Extreme mode flies the ladder only, smallest first. */
  listHills(
    mode: GameMode = 'quick',
  ): { id: string; name: string; hsM: number; group: HillGroup }[] {
    const all = Object.values(HILL_CATALOG);
    const inRoom = this.mp.getSnapshot().code !== null;
    const shown = (mode === 'extreme' ? extremeLadder(all) : all).filter(
      (h) => !inRoom || isRoomHill(h),
    );
    return shown.map((h) => ({ id: h.id, name: h.name, hsM: h.hsM, group: hillGroup(h) }));
  }

  // ── HUD store (useSyncExternalStore contract) ────────────────────────────

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): HudSnapshot => this.snapshot;

  // ── telemetry (overlay contract v1) ──────────────────────────────────────

  telemetryStream(): TelemetryStream {
    return {
      contractVersion: TELEMETRY_CONTRACT_VERSION,
      hillId: this.hillId,
      profileId: this.profileId,
      dtS: TEL_EVERY / TICK_HZ,
      distanceM: this.curr.distanceM,
      outcome: this.landing?.outcome ?? '',
      frames: this.frames,
    };
  }

  // ── internals ─────────────────────────────────────────────────────────────

  /** The jump counts against others: the stands and the announcer care. */
  private competing(): boolean {
    return this.tour !== null || this.comp !== null;
  }

  /** Place of the jump just scored among everything shown so far. */
  private rankNow(): number | null {
    if (this.tour) return this.show.rankOf(humanIdx(this.tour));
    return this.comp && this.score ? compPlayerRank(meetEntries(this.comp)) : null;
  }

  /** The announcer calls the player to the start, once the screen is theirs. */
  private callMe(): void {
    if (!this.atStart || !this.competing() || this.show.onAir) return;
    if (this.tour && this.tour.phase !== 'playing') return;
    const me = this.active();
    if (me.name.trim()) this.audio.announce(startCall({ ...me, bib: this.bibNumber() }), 0.4, true);
  }

  private hillDef(): HillDefinition {
    return resolveProcHill(this.hillId) ?? getHill(this.hillId);
  }

  private profile(): TuningProfile {
    const key = `${this.profileId}|${abilityTag(this.traitsNow)}`;
    if (this.flownProfile?.key !== key)
      this.flownProfile = {
        key,
        profile: applyAbilities(PROFILES[this.profileId]!, this.traitsNow),
      };
    return this.flownProfile.profile;
  }

  private built(): BuiltHill {
    return this.builtFor(this.hillId);
  }

  /** Cached build for ANY hill id (live spectating renders the jumper's
   *  hill); throws for unknown ids — callers guard. */
  private builtFor(id: string): BuiltHill {
    let b = this.builtCache.get(id);
    if (!b) {
      b = buildHill(resolveProcHill(id) ?? getHill(id));
      this.builtCache.set(id, b);
    }
    return b;
  }

  /** Which hill the SCENE shows that isn't ours (live spectating). Visual
   *  swap only — the local simulation keeps its own hill, hillId and
   *  physics; `null` means "our own hill" (the normal state). */
  private sceneHill: string | null = null;

  private setSceneHill(id: string | null): void {
    if (this.sceneHill === id) return;
    this.sceneHill = id;
    this.scene.setHill(this.builtFor(id ?? this.hillId));
    this.scene.applyWeather(this.weatherSpec());
  }

  /** Stop following: the scene returns to OUR hill and our own idle view. */
  private endLiveFollow(): void {
    this.liveKey = null;
    this.liveFeed = null;
    this.liveHillId = null;
    this.setSceneHill(null);
    this.dressJumper();
  }

  /** Traits the running simulation was built with, and the profile they give. */
  private traitsNow: Abilities = NO_ABILITIES;
  private flownProfile: { key: string; profile: TuningProfile } | null = null;

  /** Traits that count for the next jump: none in the sandbox and in a room
   *  flown on equal terms. */
  private flownTraits(): Abilities {
    if (this.mode === 'sandbox' || this.daily) return NO_ABILITIES;
    const room = this.mp.getSnapshot();
    return room.code !== null && !room.traits ? NO_ABILITIES : this.active().traits;
  }

  /** How the run begins, for the simulation, the replay and its hash. */
  private startNow(): StartConditions | undefined {
    const s = conditionsOf(this.gates, this.barTicks);
    return this.gatesHere() && !isPlainStart(s) ? s : undefined;
  }

  private createSim(): Simulation {
    this.traitsNow = this.flownTraits();
    // M27 sandbox: labeled physics deviations, applied only while sandbox mode
    // is selected — knobs persist but never leak into other modes' physics.
    const sandbox = this.mode === 'sandbox' ? sandboxSimConfig(this.sandboxParams) : null;
    return createSimulation({
      hill: this.hillDef(),
      profileId: this.profileId,
      windSeed: this.windSeed(),
      tickRateHz: TICK_HZ,
      assist: this.assist,
      abilities: this.traitsNow,
      start: this.startNow(),
      ...(sandbox
        ? {
            physicsOverrides: sandbox.physicsOverrides,
            massKg: sandbox.massKg,
            windOverride: { baseHeadwindMs: sandbox.headwindMs },
          }
        : {}),
      ...(this.balanceDrillOn()
        ? { windOverride: { gustiness: BALANCE_LEVELS[this.balanceLevel]!.gustiness } }
        : {}),
    });
  }

  /** Fresh replay recording for the jump about to be simulated (ADR-0006). */
  private newRecorder(): void {
    const who = this.active();
    const windSeed = this.windSeed();
    const start = this.startNow();
    this.rec = new ReplayRecorder(
      {
        hillId: this.hillId,
        profileId: this.profileId,
        tickRateHz: TICK_HZ,
        snapshotEveryTicks: SNAPSHOT_EVERY_TICKS,
        windSeed,
        ...(isPlain(this.traitsNow)
          ? {}
          : { abilities: ABILITY_KEYS.map((k) => this.traitsNow[k]) }),
        ...(start ? { start: [start.gate, start.waitTicks] } : {}),
        ...(who.name ? { player: who.name } : {}),
        ...(who.nation ? { nation: who.nation } : {}),
        ...(this.bibNumber() === null ? {} : { bib: this.bibNumber()! }),
        look: { ...who.look },
        configHash: hashString(
          configHashString({
            hillId: this.hillId,
            profileId: this.profileId,
            tickRateHz: TICK_HZ,
            windSeed,
            assist: this.assist,
            abilities: abilityTag(this.traitsNow),
            start: startTag(start),
            // M27: sandbox deviations change physics — the hash says so.
            physicsTag:
              this.mode === 'sandbox'
                ? sandboxTag(this.sandboxParams)
                : this.balanceDrillOn()
                  ? `gustiness:${BALANCE_LEVELS[this.balanceLevel]!.gustiness}`
                  : undefined,
          }),
        ),
      },
      SNAPSHOT_EVERY_TICKS,
    );
  }

  /**
   * Dev/E2E self-check of the recorded jump: encode → decode → re-encode and
   * report whether the bytes are stable (the format's stability contract).
   */
  private replayProbe(): {
    bytes: number;
    ticks: number;
    commands: number;
    snapshots: number;
    distanceM: number;
    outcome: string;
    roundTripStable: boolean;
  } | null {
    if (!this.lastReplay) return null;
    const json = encodeReplay(this.lastReplay);
    const reparsed = decodeReplay(json);
    return {
      bytes: json.length,
      ticks: reparsed.totalTicks,
      commands: reparsed.commands.length,
      snapshots: reparsed.snapshots.length,
      distanceM: reparsed.header.distanceM ?? 0,
      outcome: reparsed.header.outcome ?? 'unknown',
      roundTripStable: encodeReplay(reparsed) === json,
    };
  }

  // ── Replay Theater (M24) ──────────────────────────────────────────────────

  /** T — watch the last jump back (or close the theater). */
  toggleTheater(): void {
    if (this.theater) this.closeTheater();
    else if (this.show.running)
      return; // one show at a time
    else if (this.lastReplay) this.openTheater(this.lastReplay);
  }

  /** Play any decoded replay (the last jump, or a loaded .esjreplay file). */
  openTheater(file: ReplayFile): void {
    this.closeTheater();
    if (this.show.running) this.show.skipAll(); // a file dropped into a broadcast takes the stage
    const procSeed = parseProcSeed(file.header.hillId);
    if (!HILL_CATALOG[file.header.hillId] && procSeed === null) {
      this.replayError = t("Replay is from unknown hill '{hill}' — cannot stage it.", {
        hill: file.header.hillId,
      });
      this.notify();
      return;
    }
    if (procSeed !== null && this.mode !== 'sandbox') {
      // M39: generated hills fly sandbox only — same rule as live flying.
      this.replayError = t(
        "Replay is from generated hill '{hill}' — switch to Sandbox mode to watch it.",
        { hill: file.header.hillId },
      );
      this.notify();
      return;
    }
    if (file.header.hillId !== this.hillId) {
      // An event keeps its hill: only the scene travels to the recording.
      if (this.tour || this.comp || this.daily) this.setSceneHill(file.header.hillId);
      else this.setHill(file.header.hillId);
    }
    this.ghost?.reset(); // the ghost waits for a live takeoff, not a playback
    this.theater = new ReplayTheater(file);
    this.dressAs(file.header);
    this.replayError = null;
    window.addEventListener('keydown', this.onTheaterKey);
    this.scene.resetVisual();
    if (this.theaterTrajectory) this.scene.setReplayTrail(theaterTrailPoints(file, 0));
    this.notify();
  }

  closeTheater(): void {
    const was = this.theater;
    this.theater = null;
    window.removeEventListener('keydown', this.onTheaterKey);
    if (!was) return;
    this.scene.setReplayTrail(null);
    const live = this.liveKey !== null && this.liveHillId !== this.hillId;
    this.setSceneHill(live ? this.liveHillId : null);
    this.dressJumper();
    this.curr = this.sim.getState(); // hand the scene back to the live sim
    this.prev = this.curr;
    this.notify();
  }

  /** Load a saved .esjreplay (canonical esj-replay-v1 JSON). */
  theaterLoad(json: string): void {
    if (isSharedJump(json)) {
      this.takeFriend(json);
      return;
    }
    try {
      this.openTheater(decodeReplay(json));
    } catch (e) {
      this.replayError = e instanceof Error ? e.message : String(e);
      this.notify();
    }
  }

  /** Canonical JSON of what's on stage (or the last jump) — for saving. */
  theaterJson(): string | null {
    const f = this.theater?.file ?? this.lastReplay;
    return f ? encodeReplay(f) : null;
  }

  theaterToggle(): void {
    this.theater?.toggle();
    this.notify();
  }
  theaterStep(ticks: number): void {
    this.theater?.step(ticks);
    this.notify();
  }
  theaterSeek(tick: number): void {
    this.theater?.seek(tick);
    this.notify();
  }
  theaterSetSpeed(s: TheaterSpeed): void {
    this.theater?.setSpeed(s);
    this.notify();
  }
  theaterToggleTrajectory(): void {
    this.theaterTrajectory = !this.theaterTrajectory;
    if (!this.theaterTrajectory) this.scene.setReplayTrail(null);
    this.notify();
  }

  /** Keys live only while the theater is open (T itself stays global). */
  // ── The broadcast: rivals on the air ──────────────────────────────────────

  readonly show: Show;

  /** How this player reads the names of the field, their own among them. */
  private naming(): Naming {
    return {
      me: this.active(),
      nameOf: (a) => this.rivalName(a),
      nameOfId: (id) => this.jumperName(id),
    };
  }

  // ── World Cup season ──────────────────────────────────────────────────────

  private season: SeasonState | null = null;
  private seasonNight = false;
  private seasonRead = false;

  private newSeasonTour(): TourState {
    if (!this.seasonRead) {
      this.seasonRead = true;
      this.season = decodeSeason(readPref(SEASON_KEY));
    }
    if (!this.season || seasonOver(this.season))
      this.season = startSeason(
        Date.now() >>> 1,
        this.me().women,
        this.difficulty,
        this.jumper.pick,
      );
    else this.becomeAgain(this.season);
    const season = this.season;
    const field = eventField(season);
    const tour = startTournament(eventSeed(season), season.difficulty, this.profileId, {
      format: eventFormat(season),
      athletes: field.athletes,
      playerSeedPlace: field.playerPlace,
      gates: this.gatesOn,
    });
    this.seasonNight = nextEvent(season)!.night === true;
    this.flyHill(stageHillId(tour));
    this.scene.applyWeather(this.weatherSpec());
    return tour;
  }

  private bookSeasonEvent(): void {
    if (this.mode !== 'season' || !this.season || !this.tour) return;
    if (this.tour.phase === 'playing') return;
    if (bookEvent(this.season, eventResult(this.tour)))
      storePref(SEASON_KEY, encodeSeason(this.season));
  }

  /** Throw the season away and begin a new one. */
  resetSeason(): void {
    this.season = null;
    this.tour = null;
    storePref(SEASON_KEY, '');
    this.show.end();
    this.restart();
  }

  /** The season on screen has a finished event: its jumper is settled. */
  private seasonBegun(): boolean {
    return (
      (this.mode === 'season' && (this.season?.results.length ?? 0) > 0) || this.champSettled()
    );
  }

  /** The championship without the event whose rest is still on the air. */
  private champShown(): ChampState {
    const hold = this.show.unseen.size > 0 || this.show.due;
    const c = this.champ!;
    return hold && this.tour?.phase !== 'playing' && this.booked === this.tour?.seed
      ? { ...c, results: c.results.slice(0, -1) }
      : c;
  }

  private seasonView(): SeasonView | null {
    if (this.mode !== 'season' || !this.season) return null;
    // While the rest is still being shown, the standing is the one from before.
    const hold = this.show.unseen.size > 0 || this.show.due;
    const s =
      hold && this.tour?.phase !== 'playing'
        ? { ...this.season, results: this.season.results.slice(0, -1) }
        : this.season;
    return seasonView(s, this.naming());
  }

  // ── My jumper ─────────────────────────────────────────────────────────────

  private jumper: MyJumper = DEFAULT_JUMPER;
  private names: AthleteNames = {};
  private jumperPreview = false;

  /** The player's jumper, whoever stands on the hill. */
  private me(): ActiveJumper {
    return activeJumper(this.jumper, this.names);
  }

  /** Whoever stands on the hill: in a team event that can be a team mate. */
  private active(): ActiveJumper {
    const t = this.tour;
    const row = t?.teams ? t.athletes[humanIdx(t)] : undefined;
    const mate = row?.athleteId ? anyAthleteById(row.athleteId) : null;
    if (!mate) return this.me();
    return {
      key: mate.id,
      name: shownName(mate, this.names),
      nation: mate.nation,
      women: mate.women,
      look: mate.look,
      traits: mate.traits,
    };
  }

  setJumper(change: Partial<MyJumper>): void {
    const before = this.me();
    const patch = { ...change };
    if (this.seasonBegun()) {
      // A season is jumped to its end by the one who began it.
      delete patch.pick;
      delete patch.women;
    }
    this.jumper = {
      ...this.jumper,
      ...patch,
      ...(patch.name === undefined ? {} : { name: cleanName(patch.name) }),
    };
    storePref(JUMPER_KEY, encodeJumper(this.jumper));
    this.dressJumper();
    const now = this.me();
    // Somebody else, or somebody who flies differently: the parked run is built
    // anew, and the rivals are drawn again without the athlete just taken.
    if (
      now.key !== before.key ||
      now.women !== before.women ||
      abilityTag(now.traits) !== abilityTag(before.traits)
    )
      this.swapJumper();
    this.notify();
  }

  private swapJumper(): void {
    const mine = this.tour ? this.tour.cells[0]?.[humanIdx(this.tour)] : null;
    if (this.mode === 'career' && mine) this.careerEventClean = false;
    else if (this.mode !== 'season' || !this.season?.results.length) {
      this.tour = null;
      if (this.mode === 'season') this.season = null; // nothing jumped yet: a fresh one
      if (this.champ?.results.length === 0) this.champ = null;
    }
    this.comp = null;
    this.refreshPb();
    if (!this.atStart || this.theater) return; // the next attempt picks it up
    const preview = this.jumperPreview;
    this.restart();
    if (preview) this.setJumperPreview(true);
  }

  /** Rename an athlete of the field, here only; empty gives the name back. */
  renameAthlete(id: string, name: string): void {
    const next = { ...this.names };
    const clean = cleanName(name);
    if (clean.trim()) next[id] = clean;
    else delete next[id];
    this.storeNames(next);
  }

  private storeNames(names: AthleteNames): void {
    this.names = names;
    storePref(NAMES_KEY, encodeNames(names));
    this.notify();
  }

  namesJson(): string {
    return encodeNames(this.names);
  }

  /** Take over names from a file; false when it is not one. */
  loadNames(json: string): boolean {
    const names = decodeNames(json);
    if (names) this.storeNames({ ...this.names, ...names });
    return names !== null;
  }

  resetNames(): void {
    this.storeNames({});
  }

  /** A made-up jumper in the colours of the chosen nation. */
  randomJumperLook(): void {
    const { nation, look } = this.jumper;
    const women = look.hair === 'braid' || look.hair === 'long';
    this.setJumper({ look: seededLook(nation, Math.round(performance.now() * 1000), women) });
  }

  resetJumperLook(): void {
    this.setJumper({ look: DEFAULT_JUMPER.look });
  }

  /** Show the jumper on a turntable in the run-out while the player dresses them. */
  setJumperPreview(on: boolean): void {
    const free = this.atStart || this.curr.phase === 'stopped';
    this.jumperPreview = on && free && !this.theater;
    this.scene.setJumperPreview(this.jumperPreview);
    this.notify();
  }

  /** Start number of the current event, or null outside one. */
  private bibNumber(): number | null {
    return this.tour && this.tour.phase !== 'eliminated' ? playerBib(this.tour) || null : null;
  }

  /** Dress the scene's jumper as the one on the hill, and tell the room. */
  private dressJumper(): void {
    const who = this.active();
    this.scene.setStartGate(this.gateNow());
    this.scene.setStartLight(this.light?.color ?? null);
    this.scene.setJumperLook(who.look);
    this.scene.setJumperBib(this.bibNumber(), who.nation);
    const key = JSON.stringify([who.nation, who.look]);
    if (key === this.toldLook) return;
    this.toldLook = key;
    this.mp.setJumper({ nation: who.nation, look: { ...who.look } });
  }
  private toldLook = '';

  /** Dress the scene's jumper as somebody else: a pilot of the room, a replay. */
  private dressAs(who: {
    look?: unknown;
    nation?: string;
    bib?: number;
    /** As in a replay header: the start gate comes first. */
    start?: number[];
  }): void {
    this.scene.setStartGate(who.start?.[0] ?? 0);
    this.scene.setStartLight(null);
    this.scene.setJumperLook(readLook(who.look) ?? DEFAULT_JUMPER.look);
    this.scene.setJumperBib(who.bib ?? null, who.nation ?? '');
  }

  private readonly onTheaterKey = (e: KeyboardEvent): void => {
    const t = this.theater;
    if (!t) return;
    switch (e.code) {
      case 'Space':
        e.preventDefault();
        if (!e.repeat) t.toggle();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        t.step(e.shiftKey ? -10 : -1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        t.step(e.shiftKey ? 10 : 1);
        break;
      case 'Escape':
        this.closeTheater();
        return;
      default:
        return;
    }
    this.notify();
  };

  /**
   * Phase 7 one-button rhythm: the primary key (Space by default) means go ·
   * jump · land · again depending on where the attempt is (controls.ts).
   * Runs once per rendered frame, before the sim steps.
   */
  // ── Controller (Phase 15) ─────────────────────────────────────────────────

  private readonly padReader = new PadReader();
  /** Controller in the player's hands; null while they use keys or the mouse. */
  private pad: PadFamily | null = null;
  private padLift = 0;
  /** The menu's ear for the controller (Hud): true when it used the command. */
  padMenu: ((cmd: PadCommand | 'menu') => boolean) | null = null;

  private setPad(pad: PadFamily | null): void {
    if (this.pad === pad) return;
    this.pad = pad;
    if (pad === null) this.padLift = 0;
    else this.touch = false;
    this.notify();
  }

  // ── Touch (Phase 21, ADR-0023) ────────────────────────────────────────────

  /** The player uses their fingers: hints, buttons and the lean follow. */
  private touch = isTouchDevice();
  private readonly finger = new TouchStick();
  private fingerY = 0;

  private setTouch(on: boolean): void {
    if (this.touch === on) return;
    this.touch = on;
    if (on) this.pad = null;
    else this.finger.reset();
    this.notify();
  }

  /** What is in the player's hands, when it is not a keyboard. */
  private hand(): Hand | null {
    return this.pad ?? (this.touch ? 'touch' : null);
  }

  /** Lean of a stick or a finger, −1..1; null while keys or the mouse are in use. */
  private stickLean(): number | null {
    return this.pad !== null ? this.padLift : this.touch ? this.finger.lift : null;
  }

  /** The big button, or a tap on the hill: go is not among its jobs. */
  tapPrimary(down: boolean): void {
    if (down && !this.atStart) this.input.fire('crouch');
    else this.input.release('crouch');
  }

  private readonly onHillDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') return;
    this.setTouch(true);
    if (this.show.onAir || this.theater || this.atStart) return;
    this.fingerY = e.clientY;
    const second = this.finger.active;
    this.finger.begin(e.pointerId, e.clientY, window.innerHeight);
    // On the inrun a tap is the takeoff; in the air one finger flies, a second one lands.
    if (this.curr.phase === 'inrun' || second) this.input.fire('crouch');
  };
  private readonly onHillMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') return;
    this.fingerY = e.clientY;
    if (this.curr.phase === 'flight') this.finger.move(e.pointerId, e.clientY);
  };
  private readonly onHillUp = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') return;
    this.finger.end(e.pointerId);
    this.input.release('crouch');
  };

  /** Phones find their own quality until the player chooses one. */
  private auto: AutoQuality | null = null;

  private applyAuto(): void {
    if (!this.auto) return;
    const l = AUTO_LEVELS[this.auto.level]!;
    this.quality = l.quality;
    this.tweaks = { ...this.tweaks, renderScale: l.renderScale };
    this.applyGraphics();
    storePref('esj-auto-quality', this.auto.encode());
  }

  /** The screen of a phone stays lit while the page is in front. */
  private wake: WakeLockSentinel | null = null;
  private readonly keepAwake = (): void => {
    if (!this.touch || document.visibilityState !== 'visible' || this.wake) return;
    // Only over https; elsewhere the phone keeps its own habits.
    void navigator.wakeLock
      ?.request('screen')
      .then((lock) => {
        this.wake = lock;
        lock.addEventListener('release', () => (this.wake = null));
      })
      .catch(() => undefined);
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.setPad(null);
    this.setTouch(e.pointerType === 'touch');
  };

  /** Label of an action on whatever the player is holding. */
  private keyName(action: BindAction): string {
    const hand = this.hand();
    return (hand && handLabel(action, hand)) ?? labelList(this.bindings, action);
  }

  private readPad(dt: number): void {
    const f = this.padReader.poll(navigator.getGamepads?.() ?? [], dt);
    if (!f) return;
    if (f.touched) this.setPad(f.family);
    this.padLift = f.lift;
    for (const b of f.released) {
      if (b === PAD.up) this.input.release('pitchUp');
      else if (b === PAD.down) this.input.release('pitchDown');
      else {
        const action = padAction(b);
        if (action) this.input.release(action);
      }
    }
    for (const b of f.pressed) this.padPress(b);
    for (const b of f.repeated) this.padRepeat(b, f);
  }

  private riding(): boolean {
    return (
      !this.atStart &&
      !this.show.onAir &&
      (this.curr.phase === 'inrun' || this.curr.phase === 'flight')
    );
  }

  private padPress(b: number): void {
    if (this.theater) {
      if (b === PAD.south) this.theaterToggle();
      else if (b === PAD.left || b === PAD.right) this.theaterStep(b === PAD.left ? -24 : 24);
      else if (b === PAD.east || b === PAD.north) this.closeTheater();
      else if (b === PAD.west) this.cycleCamera();
      return;
    }
    if (this.riding()) {
      if (b === PAD.up) this.input.fire('pitchUp');
      else if (b === PAD.down) this.input.fire('pitchDown');
    } else {
      const cmd = MENU_COMMANDS[b];
      if (cmd && this.padMenu?.(cmd)) return;
    }
    if (b === PAD.start) {
      this.padMenu?.('menu');
      return;
    }
    const action = padAction(b);
    if (action) this.input.fire(action);
  }

  /** A direction held down: on through the menu, or through the recording. */
  private padRepeat(b: number, f: PadFrame): void {
    if (f.pressed.includes(b)) return;
    if (this.theater || !this.riding()) {
      if (this.theater && b !== PAD.left && b !== PAD.right) return;
      this.padPress(b);
    }
  }

  private processPrimary(): void {
    if (!this.input.queued.primary) return;
    this.input.queued.primary = false;
    if (this.theater) return; // the theater owns Space (play/pause)
    if (this.show.onAir) {
      this.input.consumeHold();
      this.show.skipOne();
      return;
    }
    const act = primaryAction({
      phase: this.curr.phase,
      atStart: this.atStart,
      takeoffPending: this.curr.takeoffPending,
      landedAgeS: this.landing ? this.curr.timeS - this.landing.timeS : null,
      takeoff: this.controlPrefs.takeoff,
    });
    switch (act) {
      case 'go':
        this.input.consumeHold();
        this.go();
        break;
      case 'again':
        this.input.consumeHold();
        this.restart(); // back to the bar; the next press is the go
        break;
      case 'takeoff':
        this.input.queued.takeoff = true;
        break;
      case 'telemark':
        this.input.consumeHold();
        this.input.queued.telemark = true;
        break;
      case 'none':
        break;
    }
  }

  /** Leave the start bar: the run starts now. */
  go(): void {
    if (this.jumperPreview) this.setJumperPreview(false);
    if (!this.atStart) return;
    if (this.eventIdle()) {
      this.restart(); // nobody to jump any more: on to the next event
      return;
    }
    if (this.light && this.light.color !== 'green') {
      // Not yet: the jumper lets go by themselves the moment the light turns.
      this.goArmed = !this.goArmed;
      this.notify();
      return;
    }
    if (this.daily) {
      const { date } = this.daily;
      if (attemptsLeft(dayOf(this.book, date)) === 0) return;
      this.storeBook(spendAttempt(this.book, date, dateOf(new Date())));
      this.dailyNote = null;
    }
    this.atStart = false;
    this.light = null;
    this.scene.setStartLight(null);
    if (this.barTicks > 0) this.newRecorder(); // the wait belongs into its header
    if (this.balanceDrillOn()) {
      // Only the flight is practised: ride the approach ahead, same simulation.
      this.joinInrun(BALANCE_DRILL_LEAD_S);
      this.curr = this.sim.getState();
      this.prev = this.curr;
    }
    // A HUD control clicked while parked must not keep the game keys.
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) active.blur();
    this.acc = 0;
    this.notify();
  }

  /** Subscribe to the per-frame HUD channel (returns the unsubscribe). */
  subscribeLive = (fn: (f: LiveFrame) => void): (() => void) => {
    this.liveSubs.add(fn);
    fn(this.live);
    return () => this.liveSubs.delete(fn);
  };

  /** Balance gauge data for this rendered frame (null outside such a flight). */
  private balanceFrame(): LiveFrame['balance'] {
    const s = this.curr;
    const b = this.profile().balance;
    if (!b || s.phase !== 'flight' || s.balanceDeg === undefined || this.theater) return null;
    return {
      ...readBalance(s.balanceDeg, s.balanceRateDegS ?? 0, s.tumble ?? 0, b),
      gust: s.tumble === 0 ? gustWarning(this.sim.sampleGustAhead(GUST_WARN_S)) : null,
      ...this.scene.screenOf(s.x, s.y + 0.9),
    };
  }

  private emitLive(): void {
    const s = this.curr;
    const f = this.live;
    f.phase = s.phase;
    f.atStart = this.atStart;
    f.cue = this.cue();
    f.alphaDeg = (s.alphaRad * 180) / Math.PI;
    f.bandDeg = s.styleBandDeg;
    f.targetDeg = s.phase === 'flight' ? this.attitude.target : null;
    f.balance = this.balanceFrame();
    const tk = this.profile().takeoff;
    const bar =
      s.phase === 'inrun' && !this.atStart && !this.theater && !this.balanceDrillOn()
        ? timingBar(
            s.trackS,
            s.speed,
            this.built().poly.marks.tableEdgeS,
            tk.idealLeadM,
            tk.timingTauS,
          )
        : null;
    f.timingBar = bar ? { ...bar, leadS: TIMING_BAR_LEAD_S, pressed: this.takeoffPressed } : null;
    for (const fn of this.liveSubs) fn(f);
  }

  private pushIntent(): void {
    const cmd: PlayerCommand = {};
    let relevant = false;
    const held = this.input.held;
    if (this.curr.phase === 'inrun') {
      // Phase 7: the inrun crouch is automatic in every scheme (the classic
      // hold is now only the release-timing gesture) — the human rides the
      // same tuck as the bots and the calibration runner.
      cmd.crouch = true;
      if (this.balanceDrillOn()) {
        const tk = this.built().poly.marks.tableEdgeS - this.profile().takeoff.idealLeadM;
        if (!this.takeoffPressed && this.curr.trackS + this.curr.speed * SIM_DT >= tk) {
          cmd.takeoff = true;
          cmd.crouch = false;
          this.takeoffPressed = true;
        }
      } else if (this.input.queued.takeoff) {
        const edgeS = this.built().poly.marks.tableEdgeS;
        if (this.curr.trackS > edgeS - TAKEOFF_PRESS_WINDOW_M) {
          cmd.takeoff = true;
          cmd.crouch = false;
          this.takeoffPressed = true;
        } else {
          // Phase 7 (review P5): the sim ignores presses this early, which
          // used to turn the jump into a passive hop labelled "late". Refuse
          // it visibly and keep the jump alive for a proper press.
          this.earlyPressT = this.curr.timeS;
        }
      }
      relevant = true;
    } else if (this.curr.phase === 'flight') {
      // Phase 7 (review P4): past the edge the sim keeps a short graded
      // hold-off window open (`takeoffPending`) — but it already reports
      // `flight`, so presses used to be dropped and every slightly-late
      // release collapsed into the passive hop.
      if (this.curr.takeoffPending && this.input.queued.takeoff) {
        cmd.takeoff = true;
        this.takeoffPressed = true;
      }
      const lean = this.stickLean();
      if (this.curr.balanceDeg !== undefined) {
        // Phase 8: the player shifts their weight; nothing holds the attitude.
        if (this.curr.takeoffPending || this.curr.tumble !== 0) {
          this.weightShift = 0;
        } else {
          this.weightShift =
            lean !== null && !held.pitchUp && !held.pitchDown
              ? stickShift(this.weightShift, lean, SIM_DT)
              : lean !== null || this.balanceControl === 'keys'
                ? keyShift(this.weightShift, held.pitchUp, held.pitchDown, SIM_DT)
                : mouseShift(this.pointerNy, this.curr.balanceRateDegS ?? 0);
        }
        cmd.pitch = this.weightShift;
      } else if (this.flightControl === 'follow') {
        // M18 aim model: pointer height aims relative to the ribbon the
        // player sees; the loop flies the ski attitude to that aim.
        this.followLoop.setPitchRate(this.profile().stability.pitchRateDegS);
        cmd.pitch = this.followLoop.update(
          alphaAimFromPointer(
            lean !== null ? 0.5 - lean * 0.25 : this.pointerNy,
            this.curr.styleBandDeg,
          ),
          (this.curr.alphaRad * 180) / Math.PI,
          SIM_DT,
        );
      } else if (this.flightControl === 'drag') {
        cmd.pitch = lean ?? dragPitchCmd(this.pointerVel.velocityUpPxS);
      } else if (this.flightControl === 'hold') {
        // Phase 7 attitude hold: keys trim a held attitude target and the
        // delay-safe follow loop flies the skis there (review P8).
        if (this.curr.takeoffPending) {
          cmd.pitch = 0;
        } else {
          if (this.attitude.target === null) {
            this.attitude.begin(this.curr.styleBandDeg);
            this.followLoop.reset();
          }
          const stab = this.profile().stability;
          const target = this.attitude.update(
            held.pitchUp || (lean ?? 0) > 0.3,
            held.pitchDown || (lean ?? 0) < -0.3,
            SIM_DT,
            stab.stallAlphaDeg,
          )!;
          this.followLoop.setPitchRate(stab.pitchRateDegS);
          cmd.pitch = this.followLoop.update(target, (this.curr.alphaRad * 180) / Math.PI, SIM_DT);
        }
      } else {
        cmd.pitch = lean || (held.pitchUp ? 1 : 0) + (held.pitchDown ? -1 : 0);
      }
      // Phase 7: the V opens on its own right after takeoff unless the
      // player chose manual V (the runner's timing: bots fly the same V).
      cmd.vOpen =
        this.controlPrefs.v === 'auto'
          ? autoV(this.takeoffT === null ? null : this.curr.timeS - this.takeoffT)
          : held.vOpen
            ? 1
            : 0;
      if (this.input.queued.telemark) cmd.telemark = true;
      relevant = true;
    }
    if (relevant) {
      // Replay capture rides the same stream: the recorder stores its own
      // quantized projection, so reusing/mutating `cmd` afterwards is safe.
      // The simulation gets exactly what the replay stores: balance amplifies
      // even a rounding difference (ADR-0017).
      const flown = quantizeCommand(cmd);
      this.rec?.command(this.sim.tick, flown);
      this.sim.pushCommand(this.sim.tick, flown);
    }
    this.input.clearQueued();
  }

  /** Balance half of the landing verdict: why it went down, and how often. */
  private noteLandingBalance(outcome: LandingOutcome): void {
    const b = this.profile().balance;
    if (!b) return;
    const down = outcome === 'fall' || outcome === 'crash';
    this.fallStreak = down && this.assist === 'off' ? this.fallStreak + 1 : 0;
    if (this.balanceNote !== null || outcome === 'telemark') return;
    const dev = this.curr.balanceDeg ?? 0;
    const unsteady = unsteadinessDeg(dev, this.curr.balanceRateDegS ?? 0, b);
    this.balanceNote = unsettledNote(dev, unsteady, b);
  }

  private handleEvents(events: SimEvent[]): void {
    for (const e of events) {
      if (e.kind === 'takeoff') {
        this.takeoffT = e.timeS;
        this.finger.recentre(this.fingerY);
        this.followLoop.reset();
        const errMs = Math.round(e.timingErrorS * 1000);
        this.takeoff = {
          qualityPct: Math.round(e.quality * 100),
          timeS: e.timeS,
          errMs,
          verdict: !this.takeoffPressed
            ? 'passive'
            : e.quality >= 0.9
              ? 'perfect'
              : e.timingErrorS < 0
                ? 'early'
                : 'late',
        };
        this.takeoffExitV = this.curr.speed;
        this.takeoffTimingErrS = e.timingErrorS;
        this.audio.takeoffEvent(e.quality);
        this.scene.takeoffKick(e.quality);
        // Corridor ribbon: the racing line for a quiet corridor ride, drawn
        // once per jump from the actual takeoff state (guide, not promise).
        const takeoffWind = this.sim.sampleWind();
        const paths = corridorPaths(this.curr, this.hillDef(), this.built(), this.profile(), {
          alongMs: takeoffWind.alongMs,
          verticalMs: takeoffWind.verticalMs,
        });
        if (paths) {
          this.scene.setCorridorRibbon(paths);
          this.ribbonShown = true;
        } else {
          this.scene.clearCorridorRibbon();
          this.ribbonShown = false;
        }
        this.notify();
      } else if (e.kind === 'tumble') {
        const g = this.gustPeak;
        this.balanceNote = tumbleReason({
          direction: e.direction,
          takeoffErrMs: this.takeoffPressed ? (this.takeoff?.errMs ?? null) : null,
          ageS: this.takeoffT === null ? 9 : e.timeS - this.takeoffT,
          gustMs: e.timeS - g.timeS <= 1 ? g.ms : 0,
        });
        this.audio.tumbleEvent();
        this.scene.clearCorridorRibbon();
        this.ribbonShown = false;
        this.notify();
      } else if (e.kind === 'landing') {
        this.noteLandingBalance(e.outcome);
        this.scene.clearCorridorRibbon();
        this.ribbonShown = false;
        this.landing = {
          distanceM: e.distanceM,
          normalImpactMs: e.normalImpactMs,
          outcome: e.outcome,
          crashed: e.outcome === 'fall' || e.outcome === 'crash',
          telemarkQuality: e.telemarkQuality,
          timeS: e.timeS,
        };
        // The drill is not about metres, and its wind is not the hill's.
        if (!this.balanceDrillOn()) this.computeAttribution(e);
        // M40: honest side-by-side readout — signed metres vs the ghost's own
        // recorded final distance (null when there is nothing to compare).
        this.ghostDeltaM =
          this.ghost?.armed && this.ghost.info.distanceM !== null
            ? e.distanceM - this.ghost.info.distanceM
            : null;
        if (this.mode === 'training') this.computeDrillVerdict(e);
        else this.computeScore(e);
        if (this.mode === 'extreme' && this.extremeChallenge)
          this.extremeVerdict = judgeChallenge(this.extremeChallenge, e);
        const { kM, hsM } = this.hillDef();
        const cheer = crowdCheer(e.outcome, e.distanceM, kM, hsM);
        const rank = this.rankNow();
        this.audio.landingEvent(
          e.normalImpactMs,
          e.outcome,
          e.telemarkQuality,
          this.scene.envStats().crowd,
          { cheer, lead: rank === 1, home: this.hillDef().country === this.active().nation },
        );
        if (this.score && this.competing())
          this.audio.announce(
            resultCall({
              distanceM: e.distanceM,
              points: this.score.totalPoints,
              rank,
              fell: this.landing.crashed,
            }),
            1.8,
          );
        this.scene.landingKick(e.normalImpactMs, e.outcome === 'fall' || e.outcome === 'crash');
        this.scene.cheer(cheer);
        this.notify();
      } else if (e.kind === 'finish') {
        if (this.rec) {
          this.lastReplay = this.rec.finish({
            distanceM: e.distanceM,
            outcome: e.outcome,
          });
          this.rec = null;
          this.fileDaily(this.lastReplay);
        }
        if (this.auto?.settle()) this.applyAuto();
        this.mpAutoSubmit();
        this.show.schedule(2500);
        this.notify();
      }
    }
  }

  /**
   * M30: when the room's match is waiting for MY jump, submit the finished
   * replay + the exact observables it was scored with — the server recomputes
   * the total itself. Solo jumps never reach this path.
   */
  private mpAutoSubmit(): void {
    const snap = this.mp.getSnapshot();
    if (!snap.code || !snap.match || snap.match.phase !== 'round') return;
    if (snap.match.turnId !== snap.youId) return;
    if (!this.lastReplay || !this.lastScoreClaim) return;
    const turnKey = `${snap.match.round}:${snap.match.turnId}`;
    this.mpConsumedTurn = turnKey;
    // M31: declare the assist level so the server can rebuild (and via the
    // config hash, prove) the physics environment this jump came from.
    this.mp.submitJump(encodeReplay(this.lastReplay), this.lastScoreClaim, {
      assist: this.assist,
      ...(isPlain(this.traitsNow) ? {} : { abilities: ABILITY_KEYS.map((k) => this.traitsNow[k]) }),
    });
    // M32: sent or queued behind a dropout — either way the outcome is pending
    // from the server, and the turn must not phantom-restart while waiting.
    this.mpSubmitTurn = turnKey;
  }

  /**
   * Competition score (ruleset-fis-v1) from this jump's own observables:
   * measured distance, telemark quality, the recorded flight frames and the
   * tick-averaged flight wind. Same seed every replay → same judges.
   */
  private computeScore(e: SimEvent & { kind: 'landing' }): void {
    const def = this.hillDef();
    const flight = this.frames
      .filter((f) => f.phase === 'flight')
      .map((f) => ({ alphaDeg: f.alphaDeg, wobble: f.wobble, vOpen: f.vOpen }));
    const input: JumpScoreInput = {
      ...(this.gatesHere() ? gateInput(this.gates) : {}),
      distanceM: e.distanceM,
      outcome: e.outcome,
      telemarkQuality: e.telemarkQuality,
      flight,
      avgWindMs: this.flightWindSum / Math.max(1, this.flightWindTicks),
      seed: this.judgeSeed(),
    };
    // M30: exactly these observables travel with the mp submission — the
    // server recomputes the FIS total from them (never trusts a points claim).
    this.lastScoreClaim = input;
    this.score = computeJumpScore(scoreParams(def), input);
    if (this.daily) {
      // The day has a table of its own; the record boards never see it.
      const { distanceM, totalPoints: points } = this.score;
      this.storeBook(
        settleAttempt(this.book, this.daily.date, { distanceM, points, outcome: e.outcome }),
      );
      this.dailyUnfiled = true;
      return;
    }
    const entry: JumpRecordEntry = {
      hillId: def.id,
      profileId: this.profileId,
      distanceM: e.distanceM,
      points: this.score.totalPoints,
      outcome: e.outcome,
      tsMs: Date.now(),
      rules: SCORING_RULES,
      assist: this.assist,
      mode: this.mode,
      ...(this.active().key === OWN_JUMPER ? {} : { jumper: this.active().key }),
      ...(isPlain(this.traitsNow) ? {} : { traits: abilityTag(this.traitsNow) }),
      ...(this.gateNow() > 0 ? { gate: this.gateNow() } : {}),
    };
    this.newRecord = isRecord(this.records.load(), entry);
    this.lastEntry = {
      mode: entry.mode!,
      tags: recordTags(entry),
      ranked: this.newRecord,
      distanceM: entry.distanceM,
      hillId: def.id,
    };
    this.records.add(entry);
    this.refreshPb();
    if (this.comp && this.comp.fields[this.comp.roundIdx]) {
      const r = this.comp.roundIdx;
      this.comp.playerPts[r] = this.score.totalPoints;
      this.comp.playerDist[r] = e.distanceM;
    }
    // M36: your landing lands the tournament cell (guarded one-per-stage
    // inside the engine), resolves the cut / final, reveals the back field.
    if (this.tour) {
      recordHumanJump(this.tour, {
        distanceM: e.distanceM,
        points: this.score.totalPoints,
        outcome: e.outcome,
      });
      // M37: a career weekend books the INSTANT it decides — no dodging a
      // true finish by switching modes or settings after the fact.
      this.bookCareerWeekend();
      this.bookSeasonEvent();
      this.bookChamp();
      this.show.holdBack();
    }
  }

  /**
   * Training verdict: judge this attempt against the drill's observable.
   * No records, no FIS points — training measures, it does not rank.
   */
  private computeDrillVerdict(e: SimEvent & { kind: 'landing' }): void {
    const flight = this.frames.filter((f) => f.phase === 'flight');
    const meanWobble =
      flight.length > 0 ? flight.reduce((a, f) => a + f.wobble, 0) / flight.length : 0;
    this.drillVerdict = evaluateDrill(this.drill, {
      distanceM: e.distanceM,
      kM: this.hillDef().kM,
      outcome: e.outcome,
      telemarkQuality: e.telemarkQuality,
      meanWobble,
      balance: this.balanceMeter.tally(),
    });
    this.drillStreak = this.drillVerdict.pass ? this.drillStreak + 1 : 0;
    if (!this.balanceDrillOn()) return;
    this.balanceTip = balanceTip(this.balanceMeter.tally());
    const next = advanceLevel(this.balanceLevel, this.drillStreak);
    this.balanceLevelUp = next.up;
    if (next.up) {
      this.storeBalanceLevel(next.level);
      this.drillStreak = next.streak;
    }
  }

  private hillBest: JumpRecordEntry | null = null;

  /** The best jump of any jumper here, when it is not the active one's own. */
  private hillRecordView(): HudSnapshot['hillRecord'] {
    const e = this.hillBest;
    if (!e || jumperOf(e) === this.active().key) return null;
    return { name: this.jumperName(jumperOf(e)), points: e.points, distanceM: e.distanceM };
  }

  /** Name for a key of the record boards. */
  private jumperName(key: string): string {
    const a = anyAthleteById(key);
    return a ? shownName(a, this.names) : this.jumper.name || t('My jumper');
  }

  private refreshPb(): void {
    const def = this.hillDef();
    const all = this.records.load();
    const lowered = this.gateNow() > 0;
    this.pbEntry = bestFor(all, def.id, this.profileId, this.active().key, lowered);
    this.hillBest = bestFor(all, def.id, this.profileId, null, lowered);
  }

  /**
   * Counterfactual analysis against a reference jump on this exact hill,
   * profile and wind seed (three deterministic headless runs, ~1 ms each).
   * Runs once per jump at the landing event.
   */
  private computeAttribution(e: SimEvent & { kind: 'landing' }): void {
    // M27 honesty: the attribution runs are standard-config counterfactual sims;
    // under sandbox physics they would explain a jump by numbers that never
    // applied. No attribution beats a dishonest one.
    // Giant hills: three more minutes-long flights would freeze the landing.
    if (this.mode === 'sandbox' || this.hillDef().hsM > GIANT_HS_M) {
      this.attribution = null;
      return;
    }
    const hill = this.hillDef();
    const windSeed = this.windSeed();
    const timingErrM = this.takeoffTimingErrS * Math.max(1, this.takeoffExitV);
    const start = this.startNow();
    const r1 = runJumpOnHill(hill, {
      hillId: hill.id,
      profileId: this.profileId,
      windSeed,
      timingOffsetM: timingErrM,
      abilities: this.traitsNow,
      start,
    });
    const ref = runJumpOnHill(hill, {
      hillId: hill.id,
      profileId: this.profileId,
      windSeed,
      abilities: this.traitsNow,
      start,
    });
    const calm = runJumpOnHill(hill, {
      hillId: hill.id,
      profileId: this.profileId,
      windSeed,
      windOverride: { baseHeadwindMs: 0, crosswindMs: 0, gustiness: 0 },
      abilities: this.traitsNow,
      start,
    });
    this.attribution = buildAttribution(
      {
        distanceM: e.distanceM,
        outcome: e.outcome,
        telemarkQuality: e.telemarkQuality,
        takeoffQualityPct: this.takeoff?.qualityPct ?? 0,
      },
      r1.distanceM,
      ref.distanceM,
      calm.distanceM,
    );
  }

  private recordFrame(): void {
    if (this.frames.length >= 6000 || this.curr.phase === 'stopped') return;
    const s = this.curr;
    this.frames.push({
      tS: s.timeS,
      phase: s.phase,
      x: s.x,
      y: s.y,
      vx: s.vx,
      vy: s.vy,
      speedMs: s.speed,
      alphaDeg: (s.alphaRad * 180) / Math.PI,
      pitchDeg: (s.chordRad * 180) / Math.PI,
      vOpen: s.vOpen,
      wobble: s.wobble,
      gapM: s.heightAboveSurfaceM,
    });
  }

  private cue(): HudCue {
    const s = this.curr;
    if (this.atStart) return 'start';
    if (s.phase === 'inrun') {
      // The release cue rides the timing bar's window (≈1.4 s ahead): early
      // enough to anticipate, which the old 3 m / 118 ms "RELEASE NOW" never was.
      const tk = this.profile().takeoff;
      const bar = timingBar(
        s.trackS,
        s.speed,
        this.built().poly.marks.tableEdgeS,
        tk.idealLeadM,
        tk.timingTauS,
      );
      return bar ? 'release' : 'roll-in';
    }
    if (s.phase === 'flight') {
      // Telemark cue on time-to-contact (Phase 7, review P9): with a
      // ~0.2–0.25 s reaction the press lands near the sim's quality peak.
      // Only while the gap is actively closing — right after takeoff the gap
      // is ~0 on the table and rising; that is not a landing.
      const closingMs = (this.prev.heightAboveSurfaceM - s.heightAboveSurfaceM) / SIM_DT;
      const ttc = s.vy < 0 ? timeToContactS(s.heightAboveSurfaceM, closingMs) : null;
      return ttc !== null && ttc <= TELEMARK_CUE_TTC_S ? 'telemark' : 'flight';
    }
    const landedAge = this.landing ? s.timeS - this.landing.timeS : Infinity;
    if (s.phase === 'outrun' && landedAge < AGAIN_AFTER_LANDING_S) {
      return s.crashed ? 'crash' : 'outrun';
    }
    return 'again';
  }

  private buildSnapshot(): HudSnapshot {
    const s = this.curr;
    const def = this.hillDef();
    const wind = this.sim.sampleWind();
    const slope = this.atStart ? this.slopeWind() : [];
    return {
      lang: getLang(),
      hillId: def.id,
      hillName: def.name,
      kM: def.kM,
      hsM: def.hsM,
      hillGroup: hillGroup(def),
      tagline: def.tagline ? t(def.tagline) : null,
      accent: themeOf(def.theme).accent,
      weatherAutoLabel: t(this.weatherSpec().label).toLowerCase(),
      profileId: this.profileId,
      labels: [
        // A fictional hill's own gravity is what the hill IS, stated once here
        // with where its records live; elsewhere deviations stay warnings.
        ...tuningLabels(
          this.profile(),
          hillGroup(def) === 'fictional' ? {} : (def.physics ?? {}),
        ).map(tuningLabelText),
        ...fictionalLabels(def),
        // M20 honesty (ADR-0007): assisted jumps are tagged, never ranked.
        ...(this.assist !== 'off'
          ? [t('assist {level} — not PB-eligible', { level: t(this.assist) })]
          : []),
        // M27 honesty: quarantined modes say so on the scoreboard itself.
        ...(this.mode === 'extreme' ? [t('extreme challenge — records quarantined')] : []),
        ...(this.mode === 'sandbox' ? [t('sandbox physics — records quarantined')] : []),
        ...(this.balanceDrillOn()
          ? [
              t('training wind: gusts ×{x} of a normal day', {
                x: fx(BALANCE_LEVELS[this.balanceLevel]!.gustiness, 1),
              }),
            ]
          : []),
        // M39 honesty: a generated hill says what it is.
        ...(parseProcSeed(def.id) !== null
          ? [t('seed-generated hill — fiction; K-point band approximate (M39)')]
          : []),
        // M40 honesty: the ghost never touches physics — the score is yours.
        ...(this.ghost
          ? [
              t('ghost {name} — visual pacing only, physics untouched', {
                name: this.ghost.info.player,
              }),
            ]
          : []),
      ],
      phase: s.phase,
      speedKmh: s.phase === 'stopped' ? 0 : s.speed * 3.6,
      distanceM: s.distanceM,
      // On the bar the wind that matters is the one over the slope.
      windAlongMs: this.atStart ? slope.reduce((a, v) => a + v, 0) / slope.length : wind.alongMs,
      windVerticalMs: wind.verticalMs,
      alphaDeg: (s.alphaRad * 180) / Math.PI,
      bandDeg: s.styleBandDeg,
      bandHalfDeg: this.profile().stability.comfortHalfWidthDeg,
      stallDeg: this.profile().stability.stallAlphaDeg,
      flightControl: this.flightControl,
      wobble: s.wobble,
      charge: s.charge,
      cue: this.cue(),
      timeS: s.timeS,
      takeoffAgeS: this.takeoffT === null ? null : s.timeS - this.takeoffT,
      takeoff: this.takeoff,
      earlyPress:
        this.earlyPressT !== null && s.phase === 'inrun' && s.timeS - this.earlyPressT < 1.2,
      atStart: this.atStart,
      startGate: this.startGateView(),
      gatesOn: this.gatesOn,
      autoGoS: this.mpAutoGoS(performance.now()),
      ribbonVisible: this.tweaks.ribbon !== 'off',
      controls: { ...this.controlPrefs },
      attitudeTargetDeg: s.phase === 'flight' ? this.attitude.target : null,
      balanceOn: this.profile().balance !== undefined,
      balanceControl: this.balanceControl,
      balanceNote: this.balanceNote,
      assistHint: this.fallStreak >= ASSIST_HINT_FALLS && this.assist === 'off',
      landing: this.landing,
      predDistanceM: this.curr.phase === 'flight' ? this.predSmoothed : null,
      flownM:
        s.phase === 'flight' && def.hsM > GIANT_HS_M
          ? Math.max(0, s.trackS - this.built().poly.marks.tableEdgeS)
          : null,
      // The lock lasts exactly as long as the stance does (it used to linger
      // 1.2 s after a 0.45 s stance had already expired — review P9).
      telemarkLocked:
        this.teleLockedT !== null &&
        s.timeS - this.teleLockedT < this.profile().landing.telemarkWindowS &&
        s.phase === 'flight',
      attribution: this.attribution,
      score: this.score,
      pb: this.pbEntry,
      hillRecord: this.hillRecordView(),
      newRecord: this.newRecord,
      meeting: this.comp !== null,
      meetRound: this.comp ? this.comp.roundIdx + 1 : 0,
      meetRounds: this.comp ? this.comp.rounds : 1,
      meetFinal:
        this.comp !== null &&
        this.comp.rounds > 1 &&
        this.comp.roundIdx === this.comp.rounds - 1 &&
        this.score !== null,
      meet: this.comp
        ? compStandings(meetEntries(this.comp)).map((s) => ({
            name: this.rivalName(s.row),
            country: s.row.isPlayer ? this.active().nation : s.row.country,
            dist: s.row.dist,
            pts: s.row.pts,
            total: s.total,
            isPlayer: s.row.isPlayer,
          }))
        : [],
      rank: this.comp && this.score !== null ? compPlayerRank(meetEntries(this.comp)) : null,
      tour: this.tourView(),
      career: this.mode === 'career' ? careerView(this.career, this.careerSaved) : null,
      retryHint: this.retryHint(),
      training:
        this.mode === 'training'
          ? {
              id: this.drill,
              label: drillById(this.drill).label,
              instruction: drillById(this.drill).instruction,
              targetM: drillById(this.drill).usesTarget ? def.kM : null,
              passBandM: drillById(this.drill).usesTarget ? kBandM(def.kM) : null,
              verdict: this.drillVerdict,
              streak: this.drillStreak,
              balance: this.balanceDrillOn()
                ? {
                    level: this.balanceLevel,
                    livePct: s.phase === 'flight' ? calmPct(this.balanceMeter.tally()) : null,
                    tip: this.balanceTip,
                    levelUp: this.balanceLevelUp,
                  }
                : null,
            }
          : null,
      mode: this.mode,
      challenge:
        this.mode === 'extreme' && this.extremeChallenge
          ? { label: this.extremeChallenge.label, verdict: this.extremeVerdict }
          : null,
      sandbox: this.mode === 'sandbox' ? { ...this.sandboxParams } : null,
      procSeed: this.procSeed,
      proceduralSeed: parseProcSeed(def.id),
      ghost: this.ghost
        ? {
            player: this.ghost.info.player,
            distanceM: this.ghost.info.distanceM,
            deltaM: this.ghostDeltaM,
          }
        : null,
      ghostError: this.ghostError,
      ghostAllowed: GHOST_MODES.includes(this.mode) && !this.mp.getSnapshot().code,
      ghostLast: (() => {
        const gi = this.lastReplay ? ghostInfo(this.lastReplay) : null;
        return gi
          ? { player: gi.player, distanceM: gi.distanceM, sameHill: gi.hillId === def.id }
          : null;
      })(),
      mp: this.mp.getSnapshot(),
      mpLive:
        this.liveFeed && this.liveKey
          ? {
              name: this.liveName,
              hillId: this.liveHillId,
              stalled: this.liveFeed.stalled(performance.now()),
              staleMs: Math.max(0, performance.now() - this.liveFeed.lastAtMs),
            }
          : null,
      fps: this.fps,
      muted: this.audio.isMuted,
      volumes: this.volumes,
      voiceAvailable: this.audio.announcer.available,
      cameraMode: this.cameraMode,
      cameraLabel: t(CAMERA_LABELS[this.cameraMode]),
      overlayOn: this.overlayOn,
      quality: this.quality,
      graphics: { ...this.tweaks },
      graphicsCustom: resolveGraphics(this.quality, this.tweaks).deviations,
      bindings: this.bindings,
      controlsCustom: customSummary(this.bindings),
      jumper: this.jumper,
      names: this.names,
      active: this.active(),
      traitsOff: isPlain(this.flownTraits()) && !isPlain(this.active().traits),
      jumperPreview: this.jumperPreview,
      intro: this.scene.introRunning,
      show: this.show.view(),
      showDue: this.show.due,
      pad: this.pad,
      hand: this.hand(),
      touch: this.touch,
      showLevel: this.show.level,
      leadM: this.show.leadM,
      season: this.seasonView(),
      champ:
        this.mode === 'champ' && this.champ
          ? champView(this.champShown(), this.naming(), this.me().nation || this.teamNation())
          : null,
      teamPrefs:
        this.mode === 'team' || this.mode === 'champ'
          ? { ...this.team, nation: this.teamNation() }
          : null,
      podium: this.podium(),
      daily: this.dailyView(),
      eventIdle: this.eventIdle(),
      difficulty: this.difficulty,
      assist: this.assist,
      weather: this.weatherPref,
      weatherActive: this.weatherId(),
      stats: this.statsOpen ? buildStatsView(this.records.load(), this.listHills()) : null,
      replayAvailable: this.lastReplay !== null,
      replayError: this.replayError,
      theater: this.theater
        ? {
            playing: this.theater.playing,
            speed: this.theater.speed,
            tick: this.theater.currentTick,
            totalTicks: this.theater.totalTicks,
            timeS: this.theater.state().timeS,
            phase: this.theater.state().phase,
            hillId: this.theater.file.header.hillId,
            outcome: this.theater.file.header.outcome ?? 'unknown',
            distanceM: this.theater.file.header.distanceM ?? 0,
            trajectoryOn: this.theaterTrajectory,
            events: this.theater.events().map((e) => ({ tick: e.tick, label: e.label })),
          }
        : null,
    };
  }

  private notify(): void {
    this.snapshot = this.buildSnapshot();
    for (const l of this.listeners) l();
  }

  probe(): E2eProbe {
    const s = this.curr;
    const gfx = resolveGraphics(this.quality, this.tweaks);
    // M44: one snowStats call — it loops every flake with a camera projection,
    // so the previous double read paid a probe-only O(n) walk twice.
    const snow = this.scene.snowStats();
    return {
      phase: s.phase,
      trackS: s.trackS,
      tableEdgeS: this.built().poly.marks.tableEdgeS,
      idealLeadM: this.profile().takeoff.idealLeadM,
      gapM: s.heightAboveSurfaceM,
      vyMs: s.vy,
      alphaDeg: (s.alphaRad * 180) / Math.PI,
      bandDeg: s.styleBandDeg,
      ribbonOn: this.ribbonShown,
      speedMs: s.speed,
      charge: s.charge,
      timeS: s.timeS,
      takeoffAgeS: this.takeoffT === null ? null : s.timeS - this.takeoffT,
      distanceM: s.distanceM,
      outcome: this.landing?.outcome ?? null,
      crashed: s.crashed,
      fps: this.fps,
      envTrees: this.scene.envStats().trees,
      envCrowd: this.scene.envStats().crowd,
      snowPoints: snow.points,
      snowInView: snow.inview,
      quality: this.quality,
      gfx: {
        ...this.scene.gfxStats(),
        dressingScale: gfx.settings.dressingScale,
        snowOn: gfx.settings.snow,
        deviations: gfx.deviations,
      },
      bindings: this.bindings,
      crouchHeld: this.input.held.crouchHeld,
      atStart: this.atStart,
      balance:
        s.balanceDeg === undefined
          ? null
          : { devDeg: s.balanceDeg, rateDegS: s.balanceRateDegS ?? 0, tumble: s.tumble ?? 0 },
      difficulty: this.difficulty,
      assist: this.assist,
      windFactor: this.score?.windFactor ?? null,
      weather: this.weatherPref,
      weatherActive: this.weatherId(),
      mode: this.mode,
      hillId: this.hillId,
      sandbox: { ...this.sandboxParams },
      procSeed: this.procSeed,
      proceduralSeed: parseProcSeed(this.hillId),
      ghost: this.ghost
        ? {
            player: this.ghost.info.player,
            distanceM: this.ghost.info.distanceM,
            deltaM: this.ghostDeltaM,
            armed: this.ghost.armed,
          }
        : null,
      challenge: this.extremeChallenge
        ? {
            rivalName: this.extremeChallenge.rivalName,
            targetM: this.extremeChallenge.targetM,
            passed: this.extremeVerdict?.pass ?? null,
          }
        : null,
      lastEntry: this.lastEntry,
    };
  }

  /** M44: open a profiling window — start recording frame segments. */
  private perfReset(): void {
    this.perf.reset();
    this.perfOn = true;
    this.scene.recorder = this.perf;
    this.scene.resetPerfCounters();
  }

  /** M44: close the window and report segments + measured renderer workload. */
  private perfReport(): {
    frames: number;
    segments: Record<string, SegmentStat>;
    renderer: ReturnType<GameScene['perfStats']>;
    inventory: ReturnType<GameScene['sceneInventory']>;
  } {
    this.perfOn = false;
    this.scene.recorder = null;
    return {
      ...this.perf.report(),
      renderer: this.scene.perfStats(),
      inventory: this.scene.sceneInventory(),
    };
  }

  private frame = (now: number): void => {
    const rec = this.perfOn ? this.perf : null;
    rec?.begin();
    const dt = Math.min((now - this.lastFrameMs) / 1000, 0.25);
    this.lastFrameMs = now;
    if (dt > 0) this.fps = this.fps * 0.92 + (1 / dt) * 0.08;
    if (this.auto && !this.atStart && this.curr.phase !== 'stopped') this.auto.frame(dt);
    this.pointerVel.tick(dt);
    this.readPad(dt);
    this.processPrimary();

    // Replay Theater: the live sim is not touched — recorded states drive the
    // same scene path as live flight (camera, overlay and hill stay in charge).
    if (this.theater) {
      rec?.seg('scene');
      this.theater.advance(dt);
      const view = this.theater.state();
      if (this.theaterTrajectory) {
        this.scene.setReplayTrail(theaterTrailPoints(this.theater.file, this.theater.currentTick));
      }
      this.scene.update(view, dt, this.cameraMode, this.overlayOn, this.sim.sampleWind());
      rec?.seg('hud');
      this.hudAccum += dt;
      if (this.hudAccum >= 1 / 30) {
        this.hudAccum = 0;
        this.notify();
      }
      this.emitLive();
      this.raf = requestAnimationFrame(this.frame);
      rec?.end();
      return;
    }

    if (this.show.step(dt, now)) {
      rec?.seg('hud');
      this.hudAccum += dt;
      if (this.hudAccum >= 1 / 20) {
        this.hudAccum = 0;
        this.notify();
      }
      this.emitLive();
      this.raf = requestAnimationFrame(this.frame);
      rec?.end();
      return;
    }

    // Live spectating (M33): while we wait and a stream is running, the
    // REMOTE pilot's flight drives the scene — the same render path a local
    // jump uses. The local sim below stays exactly as it was standing.
    if (this.liveFeed && this.curr.phase === 'stopped') {
      const view = this.liveFeed.viewAt(now);
      if (view) {
        rec?.seg('scene');
        this.scene.update(view, dt, this.cameraMode, this.overlayOn, this.sim.sampleWind());
        rec?.seg('hud');
        this.hudAccum += dt;
        if (this.hudAccum >= 1 / 30) {
          this.hudAccum = 0;
          this.notify();
        }
        this.emitLive();
        this.raf = requestAnimationFrame(this.frame);
        rec?.end();
        return;
      }
      // No frames yet this turn: fall through, our idle view holds the scene
      // until the jumper's stream starts.
    }

    rec?.seg('sim');
    if (this.mpAutoGoS(now) === 0) this.go();
    this.stepBar(dt);
    // Phase 7 start bar: the world renders, the sim waits for the go.
    this.acc = this.atStart ? 0 : this.acc + dt;
    let steps = 0;
    while (this.acc >= SIM_DT && steps < 120) {
      this.pushIntent();
      this.prev = this.curr;
      this.sim.step(1);
      this.curr = this.sim.getState();
      this.rec?.tick(this.curr);
      // M40: the ghost arms at the exact live takeoff — its takeoff tick maps
      // onto ours, so both jumpers leave the table together.
      if (this.ghost && !this.ghost.armed && this.curr.phase === 'flight') {
        this.ghost.arm(this.curr.tick);
      }
      if (this.curr.phase === 'flight') {
        this.flightWindSum += this.sim.sampleWind().alongMs;
        this.flightWindTicks++;
        if (this.curr.balanceDeg !== undefined && this.curr.tumble === 0) {
          const g = this.sim.sampleGustAhead(0);
          const p = this.gustPeak;
          if (Math.abs(g) >= Math.abs(p.ms) || this.curr.timeS - p.timeS > 1)
            this.gustPeak = { ms: g, timeS: this.curr.timeS };
        }
        const bal = this.profile().balance;
        if (bal && this.curr.balanceDeg !== undefined) {
          const c = this.curr;
          this.balanceMeter.add(
            SIM_DT,
            readBalance(c.balanceDeg!, c.balanceRateDegS ?? 0, c.tumble ?? 0, bal),
          );
        }
      }
      const evs = this.sim.drainEvents();
      if (this.rec) for (const e of evs) this.rec.event(e);
      this.handleEvents(evs);
      if (this.curr.tick % TEL_EVERY === 0) this.recordFrame();
      this.acc -= SIM_DT;
      steps++;
      if (this.curr.phase === 'stopped') {
        this.acc = 0;
        break;
      }
    }
    if (this.acc > 0.5) this.acc = 0.5; // after long stalls: don't replay time
    rec?.sample('simSteps', steps);
    rec?.seg('mp');

    // M33: while it is MY turn and I am moving, stream my own state (~12/s).
    // Pure reporting — watchers only render frames, and the server drops any
    // stream that is not the current jumper's.
    const mpNow = this.mp.getSnapshot();
    if (
      this.curr.phase !== 'stopped' &&
      now - this.lastPoseSentMs >= 83 &&
      mpNow.code &&
      mpNow.match?.phase === 'round' &&
      mpNow.match.turnId === mpNow.youId
    ) {
      this.lastPoseSentMs = now;
      this.mp.sendPose(this.hillId, this.curr.phase, poseFromState(this.curr));
    }

    rec?.seg('predict');
    const wind = this.sim.sampleWind();
    // Causal-feedback projections (pure sims of the current state).
    if (this.curr.phase === 'flight') {
      const raw = predictLandingM(this.curr, this.hillDef(), this.built(), this.profile(), wind);
      if (raw !== null) {
        this.predSmoothed =
          this.predSmoothed === null ? raw : this.predSmoothed + (raw - this.predSmoothed) * 0.18;
      } else if ((this.curr.tumble ?? 0) !== 0) {
        this.predSmoothed = null; // nothing to project once balance is gone
      }
      if (this.curr.telemarkStance && !this.wasStance) this.teleLockedT = this.curr.timeS;
      this.wasStance = this.curr.telemarkStance;
    } else {
      this.predSmoothed = null;
    }

    rec?.seg('prep');
    const view = interpSimState(this.prev, this.curr, this.acc / SIM_DT);
    // M40: ghost playback feeds through on the same fractional clock the live
    // view uses — the phantom leaves the table exactly when you do.
    if (this.ghost?.armed) {
      const liveTickF = this.prev.tick + (this.curr.tick - this.prev.tick) * (this.acc / SIM_DT);
      const gt = this.ghost.tickFor(liveTickF);
      this.scene.setGhostView(this.ghost.viewFor(liveTickF));
      this.scene.setGhostTrail(gt === null ? null : theaterTrailPoints(this.ghost.file, gt));
    } else {
      this.scene.setGhostView(null);
      this.scene.setGhostTrail(null);
    }
    // In-band ribbon pulse (M18): readable in the world, not on a gauge.
    this.scene.setRibbonActive(
      this.curr.phase === 'flight' &&
        this.ribbonShown &&
        Math.abs((this.curr.alphaRad * 180) / Math.PI - this.curr.styleBandDeg) <=
          this.profile().stability.comfortHalfWidthDeg,
    );
    // Snow streaks show the gust that is about to arrive (Phase 8).
    this.scene.setGust(
      this.curr.phase === 'flight' && this.curr.balanceDeg !== undefined
        ? this.sim.sampleGustAhead(GUST_WARN_S)
        : 0,
    );
    rec?.seg('scene');
    this.scene.update(view, dt, this.cameraMode, this.overlayOn, wind);
    rec?.seg('audio');
    this.audio.frame({
      phase: view.phase,
      speedMs: view.speed,
      gapM: view.heightAboveSurfaceM,
      closing:
        view.phase === 'flight' && this.curr.heightAboveSurfaceM < this.prev.heightAboveSurfaceM,
      wobble: view.wobble,
      gateDistM:
        view.phase === 'inrun'
          ? this.built().poly.marks.tableEdgeS - this.profile().takeoff.idealLeadM - view.trackS
          : null,
      gateTimeS:
        view.phase === 'inrun' && !this.atStart
          ? (this.built().poly.marks.tableEdgeS - this.profile().takeoff.idealLeadM - view.trackS) /
            Math.max(1, view.speed)
          : null,
      // M28 audio audit: conditions get voices too — wind, weather, crowd size.
      windAlongMs: wind.alongMs,
      weather: this.weatherId(),
      crowd: this.scene.envStats().crowd,
      ...this.scene.audienceFor(view.trackS - this.built().poly.marks.tableEdgeS),
      kM: this.hillDef().kM,
      clapping: this.atStart && this.competing(),
    });
    rec?.seg('hud');
    if (this.frames.length > this.trailSent) {
      this.scene.extendTrail(this.frames, this.trailSent);
      this.trailSent = this.frames.length;
    }

    this.hudAccum += dt;
    if (this.hudAccum >= 0.12) {
      this.hudAccum = 0;
      this.show.updateLeadLine({
        phase: this.curr.phase,
        atStart: this.atStart,
        windMs: this.atStart ? this.barWind : this.sim.sampleWind().alongMs,
        gates: this.gates,
      });
      this.notify();
    }
    this.emitLive();
    this.raf = requestAnimationFrame(this.frame);
    rec?.end();
  };
}
