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
  isProfileId,
  PROFILES,
  TAKEOFF_PRESS_WINDOW_M,
  ABILITY_KEYS,
  abilityTag,
  applyAbilities,
  isPlain,
  NO_ABILITIES,
  type Abilities,
  tuningLabels,
  unsteadinessDeg,
  type AssistLevel,
  type LandingOutcome,
  type PhaseId,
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
import { computeJumpScore, type JumpScore, type JumpScoreInput } from '@esj/scoring';
import { hashString } from '@esj/shared';
import {
  PAD,
  PAD_ACTIONS,
  padLabel,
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
import { GameAudio } from './audio.ts';
import { MpClient, type MpSnapshot } from './net.ts';
import { type ScoreClaim } from '@esj/net';
import { interpSimState } from './interp.ts';
import { LiveFeed, poseFromState, poseToState } from './livefeed.ts';
import { buildAttribution, corridorPaths, predictLandingM, type Attribution } from './analysis.ts';
import {
  alphaAimFromPointer,
  dragPitchCmd,
  FollowLoop,
  isFlightControlMode,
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
import { athleteById, readLook, seededLook } from '@esj/athletes';
import { meetField, type FieldKind } from './rivals.ts';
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
import {
  bookEvent,
  CALENDAR,
  decodeSeason,
  encodeSeason,
  eventField,
  eventFormat,
  eventResult,
  eventSeed,
  nextEvent,
  SEASON_KEY,
  seasonOver,
  standings,
  startSeason,
  YOU,
  type SeasonState,
} from './season.ts';
import { crowdCheer } from '../scene/people-look.ts';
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
import { ReplayTheater, theaterTrailPoints, THEATER_SPEEDS, type TheaterSpeed } from './theater.ts';
import {
  isWeatherId,
  WEATHERS,
  weatherForAuto,
  type WeatherId,
  type WeatherSpec,
} from './weather.ts';
import {
  buildMeet,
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
  fieldCount,
  humanIdx,
  overallBoard,
  playerBib,
  recordHumanJump,
  stageBoard,
  stageHillId,
  stageLabel,
  stageRank,
  startTournament,
  waitingCount,
  type TourRow,
  type TourState,
} from './tournament.ts';
import {
  CAREER_STORAGE_KEY,
  DIVISIONS,
  WEEKENDS_PER_SEASON,
  achievementRows,
  bestRankedFinish,
  bookWeekend,
  careerPoints,
  currentEvent,
  currentSeason,
  decodeCareer,
  divisionOf,
  encodeCareer,
  fieldOf,
  rivalryRecords,
  seasonPoints,
  seasonStanding,
  startCareer,
  weekendIdxOf,
  weekendResult,
  weekendText,
  type AchievementRow,
  type CareerEventRef,
  type CareerState,
  type RivalryRecord,
  type StandingRow,
} from './career.ts';
import { ghostBestPoints, ghostBoardNote, ghostEntries, type GhostEntry } from './ghosts.ts';
import { DEFAULT_DIFFICULTY, isDifficultyTier, type DifficultyTier } from './difficulty.ts';
import { InputController } from './input.ts';
import { drillById, evaluateDrill, kBandM, type DrillId, type DrillVerdict } from './drills.ts';
import { buildStatsView, recordTags, type StatsView } from './stats.ts';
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
  type AirMode,
  type CameraMode,
  GameScene,
  type QualityTier,
} from '../scene/scene.ts';
import {
  DEFAULT_TWEAKS,
  decodeTweaks,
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
  isBalanceControl,
  keyShift,
  mouseShift,
  readBalance,
  tumbleReason,
  unsettledNote,
  type BalanceControl,
  type BalanceReading,
  type GustWarning,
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
  type TimingBar,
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

const TICK_HZ = 240;
const SIM_DT = 1 / TICK_HZ;
const TEL_EVERY = 8; // sim ticks per telemetry frame → 30 Hz overlay contract stream
const SNAPSHOT_EVERY_TICKS = 60; // full-state snapshots in replays (ADR-0006)

export type HudCue =
  'start' | 'roll-in' | 'release' | 'flight' | 'telemark' | 'outrun' | 'crash' | 'again';

/**
 * Per-frame HUD channel (Phase 7): what timing-critical UI needs every
 * rendered frame — the React snapshot only refreshes at ~8 Hz.
 */
export interface LiveFrame {
  phase: PhaseId;
  atStart: boolean;
  cue: HudCue;
  timingBar: (TimingBar & { leadS: number; pressed: boolean }) | null;
  alphaDeg: number;
  bandDeg: number;
  /** Attitude-hold target (keyboard 'hold' scheme in flight), else null. */
  targetDeg: number | null;
  /** Balance profiles in flight: the reading, the announced gust, and where the
   *  jumper is on screen (0..1) so the gauge can ride beside them. */
  balance: (BalanceReading & { gust: GustWarning | null; x: number; y: number }) | null;
}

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

/** One jump on the air, as the graphics show it. */
export interface ShowView {
  kind: 'jump' | 'highlight';
  name: string;
  nation: string;
  bib: number;
  isPlayer: boolean;
  /** Which of the jumps shown in this break it is. */
  index: number;
  of: number;
  speed: ShowSpeed;
  /** Known once they have landed. */
  result: {
    distanceM: number;
    points: number;
    total: number;
    rank: number;
    marks: readonly number[];
    droppedHigh: number;
    droppedLow: number;
    windPoints: number;
    outcome: string;
  } | null;
  leadM: number | null;
}

export interface SeasonLine {
  place: number;
  name: string;
  nation: string;
  points: number;
  isPlayer: boolean;
}

export interface SeasonView {
  women: boolean;
  /** Competitions finished, and all of them. */
  done: number;
  of: number;
  over: boolean;
  /** Top ten, and the player when further down. */
  standings: SeasonLine[];
  fourHills: SeasonLine[] | null;
  calendar: { hill: string; night: boolean; myPlace: number | null; winner: string | null }[];
}

/** All game modes. Extreme/Sandbox jumps are quarantined (records.ts). */
export type GameMode =
  | 'quick'
  | 'meet'
  | 'comp'
  | 'tournament'
  | 'season'
  | 'career'
  | 'training'
  | 'extreme'
  | 'sandbox';
export const GAME_MODES: readonly GameMode[] = [
  'quick',
  'meet',
  'comp',
  'tournament',
  'season',
  'career',
  'training',
  'extreme',
  'sandbox',
];
export function isGameMode(v: string): v is GameMode {
  return (GAME_MODES as readonly string[]).includes(v);
}
/** M40 (ADR-0016): ghost pacing is a training/challenge aid — the ranking
 *  modes (meet/comp/tournament/career) and live multiplayer structurally
 *  never see a ghost, exactly like the record-quarantine doctrine. */
export const GHOST_MODES: readonly GameMode[] = ['quick', 'training', 'extreme', 'sandbox'];

/** Persisted physics profile (Phase 7: player choices survive reloads). */
function readProfilePref(): ProfileId {
  try {
    // A key of its own since Phase 8: whatever was stored before Sport existed
    // was a choice between the old profiles, so everyone starts on Sport once.
    const v = localStorage.getItem('esj-physics');
    if (isProfileId(v)) return v;
  } catch {
    /* private mode */
  }
  return 'sport';
}

/** Flight controls of the balance profiles (Phase 8). */
function readBalanceControl(): BalanceControl {
  try {
    const v = localStorage.getItem('esj-balance-control');
    if (isBalanceControl(v)) return v;
  } catch {
    /* private mode */
  }
  return 'keys';
}

/** Persisted camera rig (Phase 7: choices survive reloads). */
function readCameraPref(): CameraMode {
  try {
    const v = localStorage.getItem('esj-camera');
    if (v && (CAMERA_MODES as readonly string[]).includes(v)) return v as CameraMode;
  } catch {
    /* private mode */
  }
  return 'side';
}

function saveCameraPref(m: CameraMode): void {
  try {
    localStorage.setItem('esj-camera', m);
  } catch {
    /* private mode */
  }
}

/** localStorage when the page may use it (private mode can throw on access). */
function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Load the career profile; `fresh` starts a new one instead. The wall clock
 * enters ONCE, at profile creation (persistence layer only — the records.ts
 * tsMs precedent), so different installs draw different seasons; every event
 * seed thereafter derives from the stored seed and the career replays.
 */
function readCareerStore(fresh = false): CareerState {
  if (!fresh) {
    try {
      const c = decodeCareer(localStorage.getItem(CAREER_STORAGE_KEY));
      if (c) return c;
    } catch {
      /* private mode */
    }
  }
  return startCareer((5150000 + (Date.now() % 10_000_000) * 7919) >>> 0);
}

/** One tournament board row, shaped for the HUD (M36). */
export interface TourRowView {
  /** null while rivals behind your bib still owe their jump. */
  rank: number | null;
  bib: number;
  name: string;
  country: string;
  isPlayer: boolean;
  dist: number | null;
  pts: number | null;
  /** Cup-round point sum so far (qualification excluded). */
  total: number;
  revealed: boolean;
}

/** M37 career framing for the HUD (null outside career mode). */
export interface CareerView {
  divisionName: string;
  seasonNum: number;
  /** 1-based weekend the player is on (after booking: the next one). */
  weekend: number;
  weekends: number;
  promoteLine: string;
  seasonPts: number;
  careerPts: number;
  /** Best CLEAN cup finish this season — the promotion candidate. */
  bestFinish: number | null;
  /** Recent booked weekends, newest first (game-honest one-liners). */
  history: string[];
  /** Booking / season summary (persists across reloads). */
  message: string | null;
  /** Did the profile actually reach localStorage? The panel says so honestly. */
  saved: boolean;
  /** M38: division standing over the season's CLEAN cup weekends (null =
   *  nothing captured yet); recomputed from stored weekend boards. */
  standing: StandingRow[] | null;
  /** Your position in `standing` (null when there is no standing yet). */
  standingYou: number | null;
  /** M38: head-to-head vs the recurring named circuit, from stored boards. */
  rivalries: RivalryRecord[];
  /** M38: game-defined badges, earned flags derived from booked weekends. */
  achievements: AchievementRow[];
}

/** Live tournament framing for the HUD: stage story, board, cut state. */
export interface TourView {
  format: string;
  stageLabel: string;
  hillId: string;
  hillName: string;
  phase: 'playing' | 'eliminated' | 'final';
  bib: number;
  fieldCount: number;
  waiting: number;
  /** Rank cut shown on the qualification board; null later in the event. */
  cutTo: number | null;
  rows: TourRowView[];
  message: string | null;
  /** True on the FINAL aggregate board (rows are cup totals). */
  showOverall: boolean;
  /** M38 ghost fields: verified MP jumps on the CURRENT stage hill, entering
   *  as labelled guests (they cannot qualify or score the aggregate). */
  ghosts: GhostEntry[];
  /** Honest one-liner about what the ledger knows about this hill. */
  ghostNote: string;
}

/** Last scored entry as the UI/E2E needs it (M27 mode/quarantine visibility). */
export interface LastEntryView {
  mode: string;
  tags: string[];
  ranked: boolean;
  distanceM: number;
  /** M39: WHICH hill scored it — an E2E must never mistake an old hop's entry. */
  hillId: string;
}

export interface HudSnapshot {
  /** Interface language: a change re-renders every text. */
  lang: Lang;
  hillId: string;
  hillName: string;
  kM: number;
  hsM: number;
  hillGroup: HillGroup;
  /** What makes a fictional or giant hill special (start card). */
  tagline: string | null;
  /** Accent colour of the hill's theme (CSS). */
  accent: string;
  /** What 'auto' weather means here. */
  weatherAutoLabel: string;
  profileId: ProfileId;
  labels: string[];
  phase: PhaseId;
  speedKmh: number;
  distanceM: number;
  windAlongMs: number;
  windVerticalMs: number;
  alphaDeg: number;
  /** Style corridor for the current flight progress (M16 α meter). */
  bandDeg: number;
  bandHalfDeg: number;
  stallDeg: number;
  /** Flight steering device (M17 mouse flight control). */
  flightControl: FlightControlMode;
  wobble: number;
  charge: number;
  cue: HudCue;
  timeS: number;
  takeoffAgeS: number | null;
  takeoff: {
    qualityPct: number;
    timeS: number;
    errMs: number;
    /** 'passive' = no press reached the sim: the legs never pushed. */
    verdict: 'perfect' | 'early' | 'late' | 'passive';
  } | null;
  /** A takeoff press was refused as too early (before the sim's press window);
   *  the key stays live — the HUD says so instead of a silent passive hop. */
  earlyPress: boolean;
  /** Phase 7: the jumper waits on the start bar for the player's go. */
  atStart: boolean;
  /** Multiplayer: seconds until a parked pilot is sent off (null = no clock). */
  autoGoS: number | null;
  /** The flight ribbon is drawn (menu option / G). */
  ribbonVisible: boolean;
  /** Phase 7 control scheme (takeoff press/hold, V auto/manual, start bar). */
  controls: ControlPrefs;
  /** Attitude-hold target (keyboard 'hold' flight scheme), else null. */
  attitudeTargetDeg: number | null;
  /** The physics profile has balance dynamics (Phase 8). */
  balanceOn: boolean;
  balanceControl: BalanceControl;
  /** One sentence on lost balance for the result band; null = nothing. */
  balanceNote: string | null;
  /** Best jump here by another jumper, when it beats the active one's. */
  hillRecord: { name: string; points: number; distanceM: number } | null;
  /** Several unassisted falls in a row: offer the Standard assist. */
  assistHint: boolean;
  landing: { distanceM: number; outcome: LandingOutcome; crashed: boolean; timeS: number } | null;
  /** Projected landing distance if current style is held (flight only). */
  predDistanceM: number | null;
  /** Giant hills in flight: distance flown so far (m); null elsewhere. */
  flownM: number | null;
  /** Telemark stance registered — the press landed (lock-in feedback). */
  telemarkLocked: boolean;
  /** Post-jump causal-feedback attribution (set once the jump is scored). */
  attribution: Attribution | null;
  /** FIS-style competition score for the last jump (ruleset-fis-v1). */
  score: JumpScore | null;
  /** Personal best for the current hill+profile (persisted locally). */
  pb: JumpRecordEntry | null;
  /** The last jump beat that personal best. */
  newRecord: boolean;
  /** 5-bot competition: quick one-round meet or 2-round competition. */
  meeting: boolean;
  /** Current round (1-based); 0 outside meets. */
  meetRound: number;
  meetRounds: number;
  /** The decided final of a multi-round competition. */
  meetFinal: boolean;
  meet: {
    name: string;
    country: string;
    dist: (number | null)[];
    pts: (number | null)[];
    total: number;
    isPlayer: boolean;
  }[];
  /** Player rank among the field once scored (1-based); null while jumping. */
  rank: number | null;
  /** M36 tournament board (Four Hills event); null outside tournament mode. */
  tour: TourView | null;
  /** M37 career panel: the season arc; null outside career mode. */
  career: CareerView | null;
  /** What pressing R does right now, in the athlete's words. */
  retryHint: string;
  /** Training mode: active drill and last verdict (null outside training). */
  training: TrainingView | null;
  /** Active game mode (M27). */
  mode: GameMode;
  /** Extreme-mode challenge framing (null outside extreme). */
  challenge: { label: string; verdict: ExtremeVerdict | null } | null;
  /** Sandbox knobs while in sandbox mode (null elsewhere; persisted). */
  sandbox: SandboxParams | null;
  /** M39: seed input for the procedural-hill field (persisted), and the seed
   *  of the CURRENT hill when it is generated (null on catalog hills). */
  procSeed: number;
  proceduralSeed: number | null;
  /** M40: ghost opponent (visual pacing only; null = off). */
  ghost: { player: string; distanceM: number | null; deltaM: number | null } | null;
  /** Honest reason the last ghost attempt was refused (cleared on success). */
  ghostError: string | null;
  /** Ghosts usable right now (mode + network allow it). */
  ghostAllowed: boolean;
  /** What "ghost: last jump" would fly, for honest button labeling. */
  ghostLast: { player: string; distanceM: number | null; sameHill: boolean } | null;
  /** M29 multiplayer lobby presence (`esj-mp-v1`). */
  mp: MpSnapshot;
  /** M33: live spectating — following the current jumper's pose stream
   *  (waiting pilots and spectators alike), or null when it is our own view. */
  mpLive: { name: string; hillId: string | null; stalled: boolean; staleMs: number } | null;
  /** Sound on/off (M toggles). */
  muted: boolean;
  fps: number;
  cameraMode: CameraMode;
  cameraLabel: string;
  overlayOn: boolean;
  quality: QualityTier;
  /** M41: granular overrides; 'auto' follows the tier preset. */
  graphics: GraphicsTweaks;
  /** Overrides actually deviating from the tier — the honest "custom" chip. */
  graphicsCustom: string[];
  /** M42: live key map (action → codes) and the honest remap summary. */
  bindings: BindingMap;
  controlsCustom: string[];
  /** The player's jumper, and whether the scene is showing them off. */
  jumper: MyJumper;
  /** Names the player gave to athletes of the field. */
  names: AthleteNames;
  /** Whoever is on the hill, resolved from the two above. */
  active: ActiveJumper;
  /** Abilities are switched off here (a room flown on equal terms, sandbox). */
  traitsOff: boolean;
  jumperPreview: boolean;
  /** The camera is flying over the venue. */
  intro: boolean;
  /** What the broadcast is showing instead of the player's own run. */
  show: ShowView | null;
  /** The broadcast goes on by itself in a moment. */
  showDue: boolean;
  /** Controller in use: hints name its buttons. */
  pad: PadFamily | null;
  showLevel: ShowLevel;
  /** Distance that takes the lead with the player's next (or current) jump. */
  leadM: number | null;
  season: SeasonView | null;
  /** Difficulty axis (M20): rival field strength for meet/competition modes. */
  difficulty: DifficultyTier;
  /** Player assist level (M20); anything but 'off' tags records (ADR-0007). */
  assist: AssistLevel;
  /** Weather preference (M26): 'auto' or a pinned condition. */
  weather: 'auto' | WeatherId;
  /** The condition actually staged on screen right now. */
  weatherActive: WeatherId;
  /** Record book overlay (M21, key P); null while closed. */
  stats: StatsView | null;
  /** Replay Theater (M24): a replay is watchable once a jump has finished. */
  replayAvailable: boolean;
  /** Honest reason when a replay failed to decode/stage (theater UI shows it). */
  replayError: string | null;
  theater: {
    playing: boolean;
    speed: number;
    tick: number;
    totalTicks: number;
    timeS: number;
    phase: PhaseId;
    hillId: string;
    outcome: string;
    distanceM: number;
    trajectoryOn: boolean;
    events: { tick: number; label: string }[];
  } | null;
}

export interface E2eProbe {
  phase: PhaseId;
  trackS: number;
  tableEdgeS: number;
  idealLeadM: number;
  gapM: number;
  vyMs: number;
  alphaDeg: number;
  bandDeg: number;
  ribbonOn: boolean;
  speedMs: number;
  charge: number;
  timeS: number;
  takeoffAgeS: number | null;
  distanceM: number;
  outcome: LandingOutcome | null;
  crashed: boolean;
  fps: number;
  /** Instanced world dressing counts (M19 identity pass). */
  envTrees: number;
  envCrowd: number;
  /** Live snowfall flake count (M26 weather staging). */
  snowPoints: number;
  /** Flakes projected inside the frustum right now (M26 staging proof). */
  snowInView: number;
  /** M41: quality tier actually in force (the preset behind the tweaks). */
  quality: QualityTier;
  /** M41: graphics state as the renderer actually applies it — measured
   *  pixel ratio + shadow flag, visible triangle budget, tier deviations. */
  gfx: {
    pixelRatio: number;
    shadows: boolean;
    triangles: number;
    dressingScale: number;
    snowOn: boolean;
    deviations: string[];
  };
  /** Difficulty axes (M20), for live E2E assertion. */
  difficulty: DifficultyTier;
  /** M42: live key map + the raw crouch hold, so the binding pipeline is
   *  provable in a browser test without a millisecond-accurate typist. */
  bindings: BindingMap;
  crouchHeld: boolean;
  /** Phase 7: parked on the start bar (sim not stepping until go). */
  atStart: boolean;
  /** Phase 8: balance state; null on profiles without it. */
  balance: { devDeg: number; rateDegS: number; tumble: number } | null;
  assist: AssistLevel;
  /** Wind factor of the last computed score (M22), for live sheet assertion. */
  windFactor: number | null;
  /** Weather preference and resolved condition (M26 staging assertion). */
  weather: 'auto' | WeatherId;
  weatherActive: WeatherId;
  /** M27: live mode, sandbox knobs, extreme challenge and quarantine proof. */
  mode: GameMode;
  sandbox: SandboxParams;
  /** M39: procedural seed input + current generated hill (null = catalog). */
  procSeed: number;
  proceduralSeed: number | null;
  /** Hill actually in force — may be a generated `proc:<seed>` id (M39). */
  hillId: string;
  /** M40: armed ghost opponent (null = off); delta only after a live landing. */
  ghost: { player: string; distanceM: number | null; deltaM: number | null; armed: boolean } | null;
  challenge: { rivalName: string; targetM: number; passed: boolean | null } | null;
  lastEntry: LastEntryView | null;
}

interface LandingEvent {
  distanceM: number;
  normalImpactMs: number;
  outcome: LandingOutcome;
  crashed: boolean;
  telemarkQuality: number;
  timeS: number;
}

/** Training-mode surface: drill framing + the verdict of the last attempt. */
export interface TrainingView {
  id: DrillId;
  label: string;
  instruction: string;
  /** Ghost target distance from the table edge (landing-precision drills). */
  targetM: number | null;
  passBandM: number | null;
  verdict: DrillVerdict | null;
  /** Balance drill: wind level (0-based), live share, advice; else null. */
  balance: { level: number; livePct: number | null; tip: string | null; levelUp: boolean } | null;
  /** Consecutive passed attempts this session (resets on a miss). */
  streak: number;
}

/**
 * Game engine: fixed-timestep simulation stepping with interpolated
 * presentation, keyboard input → PlayerCommand translation, telemetry
 * recording (contract v1) and the HUD store. The simulation itself stays in
 * @esj/sim — the engine only drives it and renders the states.
 */
export class GameEngine {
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
  private procSeed: number = (() => {
    try {
      const v = Number(localStorage.getItem('esj-proc-seed'));
      return v >= 0 && v <= 0xffffffff && Number.isFinite(v) ? Math.round(v) : 42;
    } catch {
      return 42; // private mode
    }
  })();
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
  private readonly onGesture = (): void => this.audio.unlock();
  /** M42: sound toggle — fired through the remappable bindings (KeyM default). */
  private toggleMute(): void {
    this.audio.setMuted(!this.audio.isMuted);
    try {
      localStorage.setItem('esj-mute', this.audio.isMuted ? '1' : '0');
    } catch {
      /* private mode */
    }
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
    this.hillId = hillId;
    this.scene = new GameScene(mount);
    this.quality = this.readQuality();
    this.tweaks = this.readGraphics();
    this.applyGraphics();
    this.scene.setHill(this.built());
    this.scene.setTakeoffGate(this.profile().takeoff.idealLeadM);
    this.gateLeadM = this.profile().takeoff.idealLeadM;
    let muted = false;
    try {
      muted = localStorage.getItem('esj-mute') === '1';
    } catch {
      /* private mode */
    }
    this.audio = new GameAudio(muted);
    this.bindings = this.readBindings();
    this.controlPrefs = readControlPrefs(safeStorage(), import.meta.env.DEV);
    this.input = new InputController(this.bindings, {
      onKeyboard: () => this.setPad(null),
      onRestart: () => (this.onAir() ? this.skipShow() : this.restart()),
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
    });
    this.input.setTakeoffScheme(this.controlPrefs.takeoff);
    this.input.attach();
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerdown', this.onPointerDown);
    this.flightControl = this.readFlightControl();
    this.difficulty = this.readDifficulty();
    this.assist = this.readAssist();
    this.weatherPref = this.readWeatherPref();
    this.saveCareer(); // M37: persist the profile on boot (fresh or loaded)
    this.jumper = decodeJumper(safeStorage()?.getItem(JUMPER_KEY) ?? null);
    const show = safeStorage()?.getItem('esj-show');
    if (isShowLevel(show)) this.showLevel = show;
    const pace = Number(safeStorage()?.getItem('esj-show-speed'));
    this.showSpeed = SHOW_SPEEDS.find((v) => v === pace) ?? 1;
    this.names = decodeNames(safeStorage()?.getItem(NAMES_KEY) ?? null) ?? {};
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
    let joinedName = 'Pilot';
    try {
      joinedName = localStorage.getItem('esj-mp-name') || 'Pilot';
    } catch {
      /* private mode */
    }
    if (roomParam && roomParam.trim())
      this.mp.joinRoom(roomParam.trim().toUpperCase(), joinedName, url.has('spectate'));
  }

  // ── lifecycle ─────────────────────────────────────────────────────────────

  start(): void {
    this.lastFrameMs = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    // Audio needs a user gesture (autoplay policy); M toggles sound.
    window.addEventListener('keydown', this.onGesture, { once: true });
    window.addEventListener('pointerdown', this.onGesture, { once: true });
    if (import.meta.env.DEV) {
      window.__esj = {
        sim: this.sim,
        scene: this.scene,
        probe: () => this.probe(),
        restart: () => this.restart(true),
        // Phase 7: leave the start bar / change the control scheme.
        go: () => this.go(),
        setControls: (patch: Record<string, string>) => {
          const p: Partial<ControlPrefs> = {};
          if (patch['takeoff'] === 'press' || patch['takeoff'] === 'hold')
            p.takeoff = patch['takeoff'];
          if (patch['v'] === 'auto' || patch['v'] === 'manual') p.v = patch['v'];
          if (patch['startBar'] === 'on' || patch['startBar'] === 'off')
            p.startBar = patch['startBar'];
          this.setControls(p);
        },
        setProfile: (id: ProfileId) => this.setProfile(id),
        setJumper: (patch: Partial<MyJumper>) => this.setJumper(patch),
        jumperState: () => ({
          ...this.jumper,
          preview: this.jumperPreview,
          active: this.active(),
          flown: { ...this.traitsNow },
        }),
        showState: () => ({
          view: this.showView(),
          due: this.showDueMs !== null,
          unseen: this.unseen.size,
          leadM: this.leadM,
        }),
        seasonState: () => (this.season ? structuredClone(this.season) : null),
        renameAthlete: (id: string, name: string) => this.renameAthlete(id, name),
        setHill: (id: string) => this.setHill(id),
        tourState: () => this.tourMatrix(),
        // M37: the raw stored profile — panel numbers must recompute from it.
        careerState: () => decodeCareer(encodeCareer(this.career)),
        careerSaved: () => this.careerSaved,
        resetCareer: () => this.resetCareer(),
        telemetryStream: () => this.telemetryStream(),
        // E2E determinism aid: queue the takeoff press when the live sim state
        // predicts crossing `targetTrackS`, through the production command
        // pipeline. Software-rendered browsers cannot deliver keyboard events
        // at the ≤ 8 ms precision the timing game demands, so the automated
        // pilot schedules at tick resolution instead.
        queueTakeoffAt: (targetTrackS: number) => {
          const s = this.sim.getState();
          if (s.phase !== 'inrun') return;
          const ahead = ((targetTrackS - s.trackS) / Math.max(1, s.speed)) * TICK_HZ;
          if (ahead > 0) {
            // Note: bypasses the replay command log (dev-only path; playback
            // reads snapshots + events, which still capture the jump fully).
            this.sim.pushCommand(s.tick + Math.max(1, Math.round(ahead)), {
              takeoff: true,
              crouch: false,
            });
            this.takeoffPressed = true;
          }
        },
        // M23 replay: canonical `esj-replay-v1` JSON of the last finished
        // jump (null until one completes), plus an encode/decode self-check.
        exportReplay: () => (this.lastReplay ? encodeReplay(this.lastReplay) : null),
        // M31 tolerance harness: the exact observables the last jump scored
        // with, so browser-recorded documents can be re-simmed cross-engine.
        lastScoreClaim: () => this.lastScoreClaim,
        replayProbe: () => this.replayProbe(),
        // M24 theater: deterministic playback control for E2E.
        toggleTheater: () => this.toggleTheater(),
        theaterState: () =>
          this.theater
            ? {
                playing: this.theater.playing,
                speed: this.theater.speed,
                tick: this.theater.currentTick,
                totalTicks: this.theater.totalTicks,
                hillId: this.theater.file.header.hillId,
                trajectoryOn: this.theaterTrajectory,
              }
            : null,
        theaterSeek: (tick: number) => this.theaterSeek(tick),
        theaterStep: (ticks: number) => this.theaterStep(ticks),
        theaterLoad: (json: string) => this.theaterLoad(json),
        theaterJson: () => this.theaterJson(),
        theaterSetSpeed: (s: number) => {
          if (THEATER_SPEEDS.includes(s as TheaterSpeed)) this.theaterSetSpeed(s as TheaterSpeed);
        },
        // Cross-engine playback equivalence (Phase 3 exit): the exact state
        // JSON the theater renders this tick — canonical key order, 1e-6
        // quantized, comparable byte-for-byte against Node's codec output.
        theaterFrameJson: () => (this.theater ? JSON.stringify(this.theater.state()) : null),
        // M40 ghosts: arm/clear through the production paths (E2E).
        ghostFromLast: () => this.ghostFromLast(),
        ghostLoadJson: (json: string) => this.ghostLoadJson(json),
        ghostFromTheater: () => this.ghostFromTheater(),
        ghostClear: () => this.clearGhost(),
        setFlightControl: (mode: string) => {
          if (isFlightControlMode(mode)) this.setFlightControl(mode);
        },
        setDifficulty: (tier: string) => {
          if (isDifficultyTier(tier)) this.setDifficulty(tier);
        },
        setAssist: (level: string) => {
          if (level === 'off' || level === 'standard' || level === 'beginner')
            this.setAssist(level);
        },
        setWeather: (v: string) => this.setWeather(v),
        // M41 graphics: tier + granular tweaks through the production path.
        setQuality: (tier: string) => {
          if (tier === 'low' || tier === 'medium' || tier === 'high') this.setQuality(tier);
        },
        setGraphicsTweak: (key: string, value: string) => this.setGraphicsTweak(key, value),
        // M42 remapping (E2E): returns the verbatim refusal or null.
        setBinding: (action: string, code: string) => this.setBinding(action, code),
        resetBindings: () => this.resetBindings(),
        // M27 modes: live mode switch + sandbox knob patches (E2E wiring).
        setMode: (v: string) => {
          if (isGameMode(v)) this.setMode(v);
        },
        setSandbox: (patch: Partial<Record<SandboxKey, number>>) => this.setSandbox(patch),
        // M28 audio audit: live graph snapshot (state + layer gains) for E2E.
        audioState: () => this.audio.audioState(),
        // M44 performance deep-pass: segment-recording window for the profiling
        // harness. perfReset() opens it; perfReport() closes it and returns the
        // retained per-segment stats plus the renderer workload snapshot.
        perfReset: () => this.perfReset(),
        perfReport: () => this.perfReport(),
        // M29 multiplayer: lobby presence through the production client.
        mpState: () => this.mp.getSnapshot(),
        // M33 tolerance/E2E hook: what the live spectating view follows now.
        followState: () => (this.liveKey ? { name: this.liveName, key: this.liveKey } : null),
        mpCreate: (name?: string, rounds?: number, traits?: boolean) =>
          this.mp.createRoom(name ?? 'Pilot', rounds, traits),
        mpJoin: (code: string, name?: string, spectate?: boolean) =>
          this.mp.joinRoom(code, name ?? 'Pilot', spectate ?? false),
        mpLeave: () => this.mp.leave(),
        mpReady: () => this.mp.ready(),
        mpRematch: () => this.mp.rematch(),
        // Deterministic rival field for E2E ladder assertions: the live hill
        // and jumpIndex, one named tier at a time (≈5 ms).
        field: (tier: string) =>
          isDifficultyTier(tier)
            ? buildMeet(
                this.hillDef(),
                this.profileId,
                this.jumpIndex,
                tier,
                undefined,
                meetField(this.fieldKind(), this.jumper.pick),
              ).map((r) => ({
                name: r.name,
                distanceM: r.distanceM,
                points: r.points,
              }))
            : [],
      };
    }
  }

  dispose(): void {
    this.closeTheater();
    cancelAnimationFrame(this.raf);
    this.input.detach();
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('keydown', this.onGesture);
    window.removeEventListener('pointerdown', this.onGesture);
    this.audio.dispose();
    this.mp.dispose();
    this.scene.dispose();
    delete window.__esj;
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
    this.showDueMs = null;
    this.closeTheater(); // a new attempt always takes the scene back from replay
    this.endLiveFollow(); // and from a remote stream: our own view owns the scene
    // M40: the ghost re-arms at this attempt's takeoff; its old readout dies.
    this.ghost?.reset();
    this.ghostDeltaM = null;
    this.scene.setGhostView(null);
    this.scene.setGhostTrail(null);
    const roundDone = this.score !== null;
    this.jumpIndex++;
    // M36: stage advance (with its hill swap) must run BEFORE the sim is
    // built, so the new attempt starts on the next tournament hill.
    this.updateTour(roundDone);
    this.dressJumper(); // a new start number
    this.sim = this.createSim();
    this.newRecorder();
    this.parkOnBar(go);
    this.audio.reset();
    this.curr = this.sim.getState();
    this.prev = this.curr;
    this.endShow();
    if (!go) this.beginShow(false);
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
    this.updateComp(roundDone);
    this.flightWindSum = 0;
    this.flightWindTicks = 0;
    this.predSmoothed = null;
    this.wasStance = false;
    this.teleLockedT = null;
    this.scene.resetVisual();
    this.syncGhostTarget();
    this.syncGate();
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
    if (this.controlPrefs.startBar === 'off') this.joinInrun();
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
    try {
      localStorage.setItem('esj-proc-seed', String(this.procSeed));
    } catch {
      /* private mode — session-only */
    }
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
    this.profileId = id;
    try {
      localStorage.setItem('esj-physics', id); // Phase 7: choices survive reloads
    } catch {
      /* private mode */
    }
    if (this.drill === 'balance' && this.profile().balance === undefined) this.drill = 'takeoff-k';
    this.careerEventClean = false; // M37: a mid-weekend tuning swap tags the weekend
    this.refreshChallenge();
    this.restart();
  }

  setMode(mode: GameMode): void {
    this.mode = mode;
    this.drillVerdict = null;
    this.drillStreak = 0;
    this.extremeVerdict = null;
    this.tour = null; // a mode switch starts fresh framing (M36/M37)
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
    if (this.mode !== 'tournament' && this.mode !== 'career' && this.mode !== 'season') {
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
          : this.newTour();
    const t = this.tour;
    if (!t) {
      this.tour = next();
      return;
    }
    if (t.phase !== 'playing') {
      if (roundDone) this.tour = next(); // R on the decided board
      return; // before that R, the FINAL/elimination board stands
    }
    if (!roundDone || !t.cells[t.stageIdx]?.[humanIdx(t)]) return; // retry same stage
    advanceStage(t);
    this.flyHill(stageHillId(t));
    this.askGhosts(stageHillId(t));
  }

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
    });
    this.flyHill(stageHillId(t));
    this.askGhosts(stageHillId(t));
    return t;
  }

  /** Men or women, by the jumper on the hill. */
  private fieldKind(): Exclude<FieldKind, 'classic'> {
    return this.active().women ? 'women' : 'men';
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
    try {
      localStorage.setItem(CAREER_STORAGE_KEY, encodeCareer(this.career));
      this.careerSaved = true;
    } catch {
      this.careerSaved = false;
    }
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

  private careerView(): CareerView | null {
    if (this.mode !== 'career') return null;
    const c = this.career;
    const d = divisionOf(c);
    const next = DIVISIONS[Math.min(currentSeason(c).divisionIdx + 1, DIVISIONS.length - 1)]!;
    const promoteLine =
      d.promoteTop === null
        ? t('Top division — nothing higher to earn')
        : t('Clean top-{top} cup finish (realistic profile, no assist) promotes to {division}', {
            top: d.promoteTop,
            division: t(next.name),
          });
    const all = c.seasons.flatMap((s) => s.weekends);
    const standing = seasonStanding(c);
    return {
      divisionName: t(d.name),
      seasonNum: currentSeason(c).seasonNum,
      weekend: weekendIdxOf(c) + 1,
      weekends: WEEKENDS_PER_SEASON,
      promoteLine,
      seasonPts: seasonPoints(c),
      careerPts: careerPoints(c),
      bestFinish: bestRankedFinish(c),
      history: all.slice(-6).map(weekendText).reverse(),
      message: c.note,
      saved: this.careerSaved,
      standing,
      standingYou: standing?.find((r) => r.isPlayer)?.rank ?? null,
      rivalries: rivalryRecords(c),
      achievements: achievementRows(c),
    };
  }

  /** Name of a competitor as this player wants to read it. */
  private rivalName(r: { name: string; athleteId?: string }): string {
    return (r.athleteId && this.names[r.athleteId]) || r.name;
  }

  /** Pure board snapshot for the HUD, recomputed from state on each notify. */
  private tourView(): TourView | null {
    const tour = this.tour;
    if (!tour) return null;
    const stageHill = stageHillId(tour);
    const ghosts = this.ghostsFor(stageHill);
    const ghostNote = ghostBoardNote(
      ghosts,
      this.hillDef().name,
      this.mp.getSnapshot().hillTops[stageHill] !== undefined,
      tour.stageIdx === 0,
    );
    const final = tour.phase === 'final';
    const pending = this.unseen.size > 0;
    const all = final && !pending ? overallBoard(tour) : stageBoard(tour);
    const seen = (r: TourRow): boolean => r.revealed && !this.unseen.has(r.idx);
    // Whoever has not been on the air waits below, in start order.
    const rows = pending
      ? [...all.filter(seen), ...all.filter((r) => !seen(r)).sort((a, b) => a.bib - b.bib)]
      : all;
    const bothRounds = !tour.format.qualifies && tour.stageIdx > 0;
    if (bothRounds && !(final && !pending))
      rows.sort((a, b) => Number(seen(b)) - Number(seen(a)) || (seen(a) ? b.total - a.total : 0));
    const viewRows: TourRowView[] = rows.map((r, i) => ({
      rank: seen(r)
        ? (final && !pending) || pending || bothRounds
          ? i + 1
          : stageRank(tour, tour.stageIdx, r.idx)
        : null,
      bib: r.bib,
      name: this.rivalName(r),
      country: r.isPlayer ? this.active().nation : r.country,
      isPlayer: r.isPlayer,
      dist: seen(r) ? (r.cell?.distanceM ?? null) : null,
      pts: seen(r) ? (r.cell?.points ?? null) : null,
      total: seen(r) ? r.total : 0,
      revealed: seen(r),
    }));
    const myRank = stageRank(tour, tour.stageIdx, humanIdx(tour));
    let message: string | null = null;
    if (pending)
      message = null; // no result before everybody has jumped
    else if (tour.phase === 'eliminated') {
      message = t('Did not qualify — P{p} of {all}; top {top} advance.', {
        p: myRank ?? '?',
        all: fieldCount(tour),
        top: tour.format.cutTo,
      });
    } else if (final && rows[0]) {
      const top = rows[0];
      const event = t(tour.format.name);
      message = top.isPlayer
        ? t('You win the {event}', { event })
        : t('{name} wins the {event}', { name: this.rivalName(top), event });
    }
    return {
      format: t(tour.format.name),
      stageLabel: stageLabel(tour),
      hillId: stageHillId(tour),
      hillName: this.hillDef().name,
      phase: tour.phase,
      bib: playerBib(tour),
      fieldCount: fieldCount(tour),
      waiting: Math.max(waitingCount(tour), this.unseen.size),
      cutTo: tour.stageIdx === 0 ? tour.format.cutTo : null,
      rows: viewRows,
      message,
      showOverall: (final && !pending) || bothRounds,
      ghosts,
      ghostNote,
    };
  }

  /** JSON-safe raw cell matrix for E2E honesty checks (see global.d.ts). */
  private tourMatrix() {
    const t = this.tour;
    if (!t) return null;
    return {
      seed: t.seed,
      phase: t.phase,
      stageIdx: t.stageIdx,
      cutTo: t.format.cutTo,
      athletes: t.athletes.map((a) => ({ name: a.name, isPlayer: a.isPlayer })),
      qualifiedNames: t.qualified?.map((i) => t.athletes[i]!.name) ?? null,
      cells: t.cells.map((stage) => stage.map((c) => (c ? { ...c } : null))),
      revealed: t.revealed.map((stage) => [...stage]),
      bibs: t.bibs.map((stage) => [...stage]),
    };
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
        );
        return;
      }
    }
    const bots = meetField(this.fieldKind(), this.jumper.pick);
    this.comp = newMeetState(rounds, bots);
    this.comp.fields[0] = jumpRound(hill, this.profileId, this.jumpIndex, 0, this.difficulty, bots);
  }

  /** What pressing R does right now. */
  private retryHint(): string {
    // M42: the hint names the LIVE restart key, never a hardcoded 'R'.
    const R = this.keyName('restart');
    if (this.mode === 'training') return t('{key} — next attempt', { key: R });
    const tour = this.tour;
    if (this.mode === 'tournament' && tour) {
      if (tour.phase !== 'playing') return t('{key} starts a new tournament', { key: R });
      if (this.score === null) return t('Press {key} to jump again', { key: R });
      if (tour.stageIdx === 0) return t('Cut is in — {key} starts cup round 1', { key: R });
      if (tour.stageIdx < tour.format.stageHills.length - 1)
        return t('Cup round {i} done — {key} starts round {next}', {
          i: tour.stageIdx,
          key: R,
          next: tour.stageIdx + 1,
        });
      return t('{key} starts a new tournament', { key: R });
    }
    if (this.mode === 'season' && tour) {
      if (tour.phase !== 'playing')
        return seasonOver(this.season!)
          ? t('{key} starts a new season', { key: R })
          : t('{key} — on to the next hill', { key: R });
      if (this.score === null) return t('Press {key} to jump again', { key: R });
      return t('{key} starts round 2', { key: R });
    }
    if (this.mode === 'career' && tour) {
      const c = this.career;
      if (tour.phase !== 'playing') {
        return weekendIdxOf(c) === 0
          ? t('{key} starts Season {i}', { key: R, i: currentSeason(c).seasonNum })
          : t('{key} starts weekend {i}/{all}', {
              key: R,
              i: weekendIdxOf(c) + 1,
              all: WEEKENDS_PER_SEASON,
            });
      }
      if (this.score === null) return t('Press {key} to jump again', { key: R });
      if (tour.stageIdx === 0) return t('Cut is in — {key} starts cup round 1', { key: R });
      if (tour.stageIdx < tour.format.stageHills.length - 1)
        return t('Cup round {i} done — {key} starts round {next}', {
          i: tour.stageIdx,
          key: R,
          next: tour.stageIdx + 1,
        });
      return t('{key} moves the season on', { key: R });
    }
    const c = this.comp;
    if (!c || this.score === null) return t('Press {key} to jump again', { key: R });
    if (c.rounds > 1 && c.roundIdx === c.rounds - 1)
      return t('{key} starts a new competition', { key: R });
    if (c.rounds > 1)
      return t('Round {i} done — {key} starts round {next}', {
        i: c.roundIdx + 1,
        key: R,
        next: c.roundIdx + 2,
      });
    return t('{key} — rivals jump again', { key: R });
  }

  setQuality(tier: QualityTier): void {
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
    try {
      localStorage.setItem('esj-quality', this.quality);
      localStorage.setItem('esj-graphics', encodeTweaks(this.tweaks));
    } catch {
      /* private mode etc. — not critical */
    }
  }

  private readGraphics(): GraphicsTweaks {
    try {
      return decodeTweaks(localStorage.getItem('esj-graphics'));
    } catch {
      return { ...DEFAULT_TWEAKS };
    }
  }

  // ── M42 input remapping ──────────────────────────────────────────────────

  private readBindings(): BindingMap {
    try {
      return decodeBindings(localStorage.getItem('esj-keys'));
    } catch {
      return decodeBindings(null);
    }
  }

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
    try {
      localStorage.setItem('esj-keys', encodeBindings(this.bindings));
    } catch {
      /* private mode — the session still remaps, it just won't survive */
    }
    return null;
  }

  resetBindings(): void {
    this.bindings = decodeBindings(null);
    this.input.setBindings(this.bindings);
    this.notify();
    try {
      localStorage.removeItem('esj-keys');
    } catch {
      /* private mode */
    }
  }

  /** Pause the game keyboard while the Controls panel captures a key. */
  beginRemapCapture(): void {
    this.input.setCapture(true);
  }

  endRemapCapture(): void {
    this.input.setCapture(false);
  }

  /** Flight steering device (M17): keyboard keys, pointer-follow, pointer-drag. */
  private readFlightControl(): FlightControlMode {
    try {
      const v = localStorage.getItem('esj-flight-control');
      if (isFlightControlMode(v)) return v;
    } catch {
      /* ignore */
    }
    return 'hold';
  }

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
    try {
      localStorage.setItem('esj-flight-control', mode);
    } catch {
      /* not critical */
    }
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
    try {
      localStorage.setItem('esj-balance-control', c);
    } catch {
      /* not critical */
    }
    this.notify();
  }

  /**
   * Difficulty axis 1 (M20): rival field strength. The rivals ARE the axis,
   * so switching regenerates the field — an in-progress competition restarts
   * rather than mixing rounds decided against different opponents.
   */
  private readDifficulty(): DifficultyTier {
    try {
      const v = localStorage.getItem('esj-difficulty');
      if (isDifficultyTier(v)) return v;
    } catch {
      /* ignore */
    }
    return DEFAULT_DIFFICULTY;
  }

  setDifficulty(tier: DifficultyTier): void {
    this.difficulty = tier;
    try {
      localStorage.setItem('esj-difficulty', tier);
    } catch {
      /* not critical */
    }
    this.comp = null;
    this.tour = null; // M36: the field IS the tournament — a new field, a new event
    if (this.season && this.season.results.length === 0) this.season = null;
    this.careerEvent = null; // M37: same convention — abandon the undecided weekend
    this.careerEventClean = true;
    this.restart();
  }

  /**
   * Difficulty axis 2 (M20): player assist — the sim's own disturbance/damping
   * help (sim assistFactors), never hidden physics. The new sim takes it at
   * creation, so switching restarts the run; records stay honest by tagging.
   */
  private readAssist(): AssistLevel {
    try {
      const v = localStorage.getItem('esj-assist');
      if (v === 'off' || v === 'standard' || v === 'beginner') return v;
    } catch {
      /* ignore */
    }
    return 'off';
  }

  setAssist(level: AssistLevel): void {
    this.assist = level;
    this.careerEventClean = false; // M37: a mid-weekend assist swap tags the weekend
    try {
      localStorage.setItem('esj-assist', level);
    } catch {
      /* not critical */
    }
    this.restart();
  }

  // ── Weather & time-of-day (M26) ───────────────────────────────────────────

  private readWeatherPref(): 'auto' | WeatherId {
    try {
      const v = localStorage.getItem('esj-weather');
      if (v === 'auto' || (v && isWeatherId(v))) return v;
    } catch {
      /* private mode */
    }
    return 'auto';
  }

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
    if (v !== 'auto' && !isWeatherId(v)) return;
    this.weatherPref = v;
    try {
      localStorage.setItem('esj-weather', v);
    } catch {
      /* private mode */
    }
    this.scene.applyWeather(this.weatherSpec());
    this.notify();
  }

  cycleCamera(): void {
    if (this.show) this.show.ownCamera = true;
    const i = CAMERA_MODES.indexOf(this.cameraMode);
    this.cameraMode = CAMERA_MODES[(i + 1) % CAMERA_MODES.length]!;
    saveCameraPref(this.cameraMode);
    this.notify();
  }

  setCamera(index: number): void {
    const mode = CAMERA_MODES[index];
    if (mode) {
      if (this.show) this.show.ownCamera = true;
      this.cameraMode = mode;
      saveCameraPref(mode);
      this.notify();
    }
  }

  toggleOverlay(): void {
    this.overlayOn = !this.overlayOn;
    this.notify();
  }

  /** Record book (M21): honest aggregates over the local jump archive. */
  toggleStats(): void {
    if (this.show) return; // the screen belongs to the broadcast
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
    if (this.mode === 'sandbox') return NO_ABILITIES;
    const room = this.mp.getSnapshot();
    return room.code !== null && !room.traits ? NO_ABILITIES : this.active().traits;
  }

  private createSim(): Simulation {
    this.traitsNow = this.flownTraits();
    // M27 sandbox: labeled physics deviations, applied only while sandbox mode
    // is selected — knobs persist but never leak into other modes' physics.
    const sandbox = this.mode === 'sandbox' ? sandboxSimConfig(this.sandboxParams) : null;
    return createSimulation({
      hill: this.hillDef(),
      profileId: this.profileId,
      windSeed: 1000 + this.jumpIndex,
      tickRateHz: TICK_HZ,
      assist: this.assist,
      abilities: this.traitsNow,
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
    const windSeed = 1000 + this.jumpIndex;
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
    else if (this.show)
      return; // one show at a time
    else if (this.lastReplay) this.openTheater(this.lastReplay);
  }

  /** Play any decoded replay (the last jump, or a loaded .esjreplay file). */
  openTheater(file: ReplayFile): void {
    this.closeTheater();
    if (this.show) this.skipShow(); // a file dropped into a broadcast takes the stage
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
    if (file.header.hillId !== this.hillId) this.setHill(file.header.hillId);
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
    this.dressJumper();
    this.curr = this.sim.getState(); // hand the scene back to the live sim
    this.prev = this.curr;
    this.notify();
  }

  /** Load a saved .esjreplay (canonical esj-replay-v1 JSON). */
  theaterLoad(json: string): void {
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

  private showLevel: ShowLevel = 'all';
  private showSpeed: ShowSpeed = 1;
  private show: {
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
  private showDueMs: number | null = null;
  /** Rivals whose jump the viewer has not seen: the board keeps quiet about them. */
  private unseen = new Set<number>();
  /** Break already shown, so that a repeated attempt does not show it again. */
  private shownBreak = '';
  private leadM: number | null = null;

  /** Something is on the air, or about to be: Space and R steer the show. */
  private onAir(): boolean {
    return this.show !== null || this.showDueMs !== null;
  }

  setShowLevel(level: string): void {
    if (!isShowLevel(level)) return;
    this.showLevel = level;
    this.storePref('esj-show', level);
    if (level === 'off') this.skipShow();
    this.notify();
  }

  setShowSpeed(speed: number): void {
    const v = SHOW_SPEEDS.find((q) => q === speed);
    if (!v) return;
    this.showSpeed = v;
    this.storePref('esj-show-speed', String(v));
    this.notify();
  }

  private storePref(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private mode */
    }
  }

  /** The player has landed: the rivals behind them stay unseen until shown. */
  private holdBack(): void {
    if (!this.tour || this.showLevel === 'off') return;
    this.unseen = new Set(rivalsAround(this.tour, true));
  }

  private beginShow(afterMe: boolean): void {
    const tour = this.tour;
    this.showDueMs = null;
    if (!tour || this.showLevel === 'off') return;
    const key = `${tour.seed}:${tour.stageIdx}:${afterMe}`;
    const mine = tour.cells[tour.stageIdx]?.[humanIdx(tour)];
    if (this.shownBreak === key || (!afterMe && (mine || tour.phase !== 'playing'))) return;
    this.shownBreak = key;
    const around = rivalsAround(tour, afterMe);
    const queue: (number | OnAir)[] = airtime(tour, around, this.showLevel, afterMe);
    if (afterMe && this.lastReplay) {
      const slow = highlight(this.lastReplay, humanIdx(tour), this.score);
      if (slow) queue.unshift(slow);
    }
    this.unseen = new Set(around);
    const first = queue.shift();
    if (first === undefined) {
      this.unseen.clear();
      return;
    }
    this.jumperPreview = false;
    this.scene.setJumperPreview(false);
    this.scene.skipIntro();
    this.show = {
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
    return new AirPlayer(typeof item === 'number' ? recordRival(this.tour!, item) : item);
  }

  /** Dress and place the athlete of the item that has just come on. */
  private stageItem(): void {
    const { item } = this.show!.player;
    const tour = this.tour!;
    this.scene.resetVisual();
    if (item.idx === humanIdx(tour)) this.dressJumper();
    else {
      const a = tour.athletes[item.idx]!;
      // Jumpers with a lower number who got no airtime have jumped by now.
      const bibs = tour.bibs[tour.stageIdx]!;
      const waiting = new Set(this.show!.queue.filter((q) => typeof q === 'number'));
      for (const i of [...this.unseen])
        if (bibs[i]! < bibs[item.idx]! && !waiting.has(i)) this.unseen.delete(i);
      this.dressAs({
        look: a.athleteId
          ? athleteById(a.athleteId)!.look
          : seededLook(a.country, hashString(a.name)),
        nation: a.country,
        bib: bibs[item.idx]!,
      });
    }
    this.show!.landed = false;
    this.show!.cut = null;
    this.scene.setLeadLine(this.showLead());
    this.notify();
  }

  /** Total the leader has at this point of the broadcast, without `except`. */
  private leaderTotal(except: number): number | null {
    const tour = this.tour!;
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
    const tour = this.tour!;
    const cell = tour.cells[tour.stageIdx]?.[i];
    return cell ? cell.points + this.broughtAlong(i) : null;
  }

  private broughtAlong(i: number): number {
    const tour = this.tour!;
    return tour.format.qualifies || tour.stageIdx === 0 ? 0 : (tour.cells[0]![i]?.points ?? 0);
  }

  private showLead(): number | null {
    const { item } = this.show!.player;
    if (item.kind === 'highlight' || !item.score) return null;
    const leader = this.leaderTotal(item.idx);
    if (leader === null) return null;
    return leadDistance(this.hillDef(), leader, this.broughtAlong(item.idx), item.score.windMs);
  }

  /** The line for the player's own jump follows the wind until the takeoff. */
  private updateLeadLine(): void {
    const tour = this.tour;
    if (!tour || tour.cells[tour.stageIdx]?.[humanIdx(tour)]) {
      if (this.leadM !== null) this.scene.setLeadLine((this.leadM = null));
      return;
    }
    if (this.curr.phase !== 'inrun') return;
    const leader = this.leaderTotal(humanIdx(tour));
    const wind = this.sim.sampleWind().alongMs;
    this.leadWind = this.atStart ? wind : this.leadWind + (wind - this.leadWind) * 0.08;
    const next =
      leader === null
        ? null
        : leadDistance(this.hillDef(), leader, this.broughtAlong(humanIdx(tour)), this.leadWind);
    if (next !== this.leadM) this.scene.setLeadLine((this.leadM = next));
  }
  private leadWind = 0;

  /** One frame of the show; false when the player's own run is on screen. */
  private stepShow(dt: number, now: number): boolean {
    if (this.showDueMs !== null && now >= this.showDueMs) this.beginShow(true);
    const show = this.show;
    if (!show || this.theater) return false;
    const { player } = show;
    const cut = player.advance(dt, this.showSpeed);
    if (player.done) {
      this.nextOnAir();
      return this.show !== null;
    }
    const view = player.view();
    const landingS = player.from('landing');
    if (player.item.kind === 'jump' && landingS !== null && landingS >= 0 && !show.landed) {
      show.landed = true;
      this.unseen.delete(player.item.idx);
      const e = player.item.file.events.find((q) => q.kind === 'landing');
      if (e?.kind === 'landing') {
        const { kM, hsM } = this.hillDef();
        this.audio.landingEvent(
          e.normalImpactMs,
          e.outcome,
          e.telemarkQuality,
          this.scene.envStats().crowd,
        );
        this.scene.landingKick(e.normalImpactMs, e.outcome === 'fall' || e.outcome === 'crash');
        this.scene.cheer(crowdCheer(e.outcome, e.distanceM, kM, hsM));
      }
      this.notify();
    }
    const wanted = show.ownCamera
      ? this.cameraMode
      : (player.segment.camera ??
        directorCut(view, player.from('takeoff'), landingS, player.item.idx));
    if (cut || (wanted !== show.cut && show.cut !== null)) this.scene.cut();
    show.cut = wanted;
    const wind = { alongMs: player.item.score?.windMs ?? 0, verticalMs: 0 };
    this.scene.update(view, dt, wanted, false, wind);
    this.audio.frame({
      phase: view.phase,
      speedMs: view.speed,
      gapM: view.heightAboveSurfaceM,
      closing: view.phase === 'flight' && view.vy < 0,
      wobble: view.wobble,
      gateDistM: null,
      gateTimeS: null,
      windAlongMs: wind.alongMs,
      weather: this.weatherId(),
      crowd: this.scene.envStats().crowd,
    });
    return true;
  }

  private nextOnAir(): void {
    const show = this.show;
    if (!show) return;
    this.unseen.delete(show.player.item.idx);
    const next = show.queue.shift();
    if (next === undefined) {
      this.endShow();
      return;
    }
    show.index++;
    show.player = this.put(next);
    this.stageItem();
  }

  /** Space: the next jump. Before the show has begun it begins at once. */
  skipShown(): void {
    if (this.show) this.nextOnAir();
    else if (this.showDueMs !== null) this.showDueMs = 0;
  }

  /** R: straight to the player's own turn, or to the final board. */
  skipShow(): void {
    if (this.showDueMs !== null && this.tour)
      this.shownBreak = `${this.tour.seed}:${this.tour.stageIdx}:true`;
    this.showDueMs = null;
    this.endShow();
  }

  /** Give the scene back to the player's own run. */
  private endShow(): void {
    this.unseen.clear();
    if (!this.show) return;
    this.show = null;
    this.scene.setLeadLine(null);
    this.leadM = null;
    this.scene.resetVisual();
    this.dressJumper();
    this.audio.reset();
    this.notify();
  }

  private showView(): ShowView | null {
    const show = this.show;
    const tour = this.tour;
    if (!show || !tour) return null;
    const { item } = show.player;
    const a = tour.athletes[item.idx]!;
    const isPlayer = item.idx === humanIdx(tour);
    const s = item.score;
    const total = this.totalNow(item.idx) ?? 0;
    const rank =
      1 +
      tour.athletes.filter(
        (_, i) =>
          i !== item.idx &&
          !this.unseen.has(i) &&
          tour.revealed[tour.stageIdx]?.[i] &&
          (this.totalNow(i) ?? -Infinity) > total,
      ).length;
    return {
      kind: item.kind,
      name: isPlayer ? this.active().name || t('YOU') : this.rivalName(a),
      nation: isPlayer ? this.active().nation : a.country,
      bib: tour.bibs[tour.stageIdx]![item.idx]!,
      isPlayer,
      index: show.index,
      of: show.of,
      speed: this.showSpeed,
      result:
        s && (show.landed || item.kind === 'highlight')
          ? {
              distanceM: s.distanceM,
              points: s.totalPoints,
              total,
              rank,
              marks: s.judgeScores,
              droppedHigh: s.droppedHigh,
              droppedLow: s.droppedLow,
              windPoints: s.windPoints,
              outcome: item.file.header.outcome ?? '',
            }
          : null,
      leadM: this.showLead(),
    };
  }

  // ── World Cup season ──────────────────────────────────────────────────────

  private season: SeasonState | null = null;
  private seasonNight = false;
  private seasonRead = false;

  private newSeasonTour(): TourState {
    if (!this.seasonRead) {
      this.seasonRead = true;
      this.season = decodeSeason(safeStorage()?.getItem(SEASON_KEY) ?? null);
    }
    if (!this.season || seasonOver(this.season))
      this.season = startSeason(
        Date.now() >>> 1,
        this.active().women,
        this.difficulty,
        this.jumper.pick,
      );
    else if (this.jumper.pick !== this.season.pick || this.active().women !== this.season.women) {
      // A season is jumped to its end by the one who began it.
      this.jumper = { ...this.jumper, pick: this.season.pick, women: this.season.women };
      this.storePref(JUMPER_KEY, encodeJumper(this.jumper));
      this.dressJumper();
      this.refreshPb();
    }
    const season = this.season;
    const field = eventField(season);
    const tour = startTournament(eventSeed(season), season.difficulty, this.profileId, {
      format: eventFormat(season),
      athletes: field.athletes,
      playerSeedPlace: field.playerPlace,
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
      this.storePref(SEASON_KEY, encodeSeason(this.season));
  }

  /** Throw the season away and begin a new one. */
  resetSeason(): void {
    this.season = null;
    this.tour = null;
    this.storePref(SEASON_KEY, '');
    this.endShow();
    this.restart();
  }

  /** The season on screen has a finished event: its jumper is settled. */
  private seasonBegun(): boolean {
    return this.mode === 'season' && (this.season?.results.length ?? 0) > 0;
  }

  private seasonView(): SeasonView | null {
    if (this.mode !== 'season' || !this.season) return null;
    // While the rest is still being shown, the standing is the one from before.
    const hold = this.unseen.size > 0 || this.showDueMs !== null;
    const s = hold && this.tour?.phase !== 'playing' ? this.seasonBefore() : this.season;
    const name = (key: string): string =>
      key === YOU ? this.active().name || t('YOU') : this.jumperName(key);
    const table = (fourHills: boolean): SeasonLine[] => {
      const rows = standings(s, fourHills).map((q, i) => ({
        place: i + 1,
        name: name(q.key),
        nation: q.key === YOU ? this.active().nation : athleteById(q.key)!.nation,
        points: q.points,
        isPlayer: q.key === YOU,
      }));
      const top = rows.slice(0, 10);
      const me = rows.find((q) => q.isPlayer)!;
      return top.includes(me) ? top : [...top, me];
    };
    const four = CALENDAR.map((e, i) => (e.fourHills ? i : -1)).filter((i) => i >= 0);
    const inFour = s.results.length > four[0]! && s.results.length <= four.at(-1)! + 1;
    return {
      women: s.women,
      done: s.results.length,
      of: CALENDAR.length,
      over: seasonOver(s),
      standings: table(false),
      fourHills: inFour ? table(true) : null,
      calendar: CALENDAR.map((e, i) => {
        const board = s.results[i]?.board;
        return {
          hill: getHill(e.hillId).name.replace(/\s*HS\d+$/, ''),
          night: e.night === true,
          myPlace: board ? board.findIndex((b) => b.key === YOU) + 1 : null,
          winner: board ? name(board[0]!.key) : null,
        };
      }),
    };
  }

  private seasonBefore(): SeasonState {
    return { ...this.season!, results: this.season!.results.slice(0, -1) };
  }

  // ── My jumper ─────────────────────────────────────────────────────────────

  private jumper: MyJumper = DEFAULT_JUMPER;
  private names: AthleteNames = {};
  private jumperPreview = false;

  private active(): ActiveJumper {
    return activeJumper(this.jumper, this.names);
  }

  setJumper(change: Partial<MyJumper>): void {
    const before = this.active();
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
    try {
      localStorage.setItem(JUMPER_KEY, encodeJumper(this.jumper));
    } catch {
      /* private mode: the look lasts for this tab */
    }
    this.dressJumper();
    const now = this.active();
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
    try {
      localStorage.setItem(NAMES_KEY, encodeNames(names));
    } catch {
      /* private mode */
    }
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
    this.scene.setJumperLook(who.look);
    this.scene.setJumperBib(this.bibNumber(), who.nation);
    const key = JSON.stringify([who.nation, who.look]);
    if (key === this.toldLook) return;
    this.toldLook = key;
    this.mp.setJumper({ nation: who.nation, look: { ...who.look } });
  }
  private toldLook = '';

  /** Dress the scene's jumper as somebody else: a pilot of the room, a replay. */
  private dressAs(who: { look?: unknown; nation?: string; bib?: number }): void {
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

  private readQuality(): QualityTier {
    try {
      const v = localStorage.getItem('esj-quality');
      if (v === 'low' || v === 'medium' || v === 'high') return v;
    } catch {
      /* ignore */
    }
    return 'medium';
  }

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
    this.notify();
  }

  private readonly onPointerDown = (): void => this.setPad(null);

  /** Label of an action on whatever the player is holding. */
  private keyName(action: BindAction): string {
    return (this.pad && padLabel(action, this.pad)) ?? labelList(this.bindings, action);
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
      !this.onAir() &&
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
    if (this.onAir()) {
      this.input.consumeHold();
      this.skipShown();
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
    this.atStart = false;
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
      if (this.curr.balanceDeg !== undefined) {
        // Phase 8: the player shifts their weight; nothing holds the attitude.
        if (this.curr.takeoffPending || this.curr.tumble !== 0) {
          this.weightShift = 0;
        } else {
          this.weightShift =
            this.pad !== null && !held.pitchUp && !held.pitchDown
              ? stickShift(this.weightShift, this.padLift, SIM_DT)
              : this.pad !== null || this.balanceControl === 'keys'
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
            this.pad ? 0.5 - this.padLift * 0.25 : this.pointerNy,
            this.curr.styleBandDeg,
          ),
          (this.curr.alphaRad * 180) / Math.PI,
          SIM_DT,
        );
      } else if (this.flightControl === 'drag') {
        cmd.pitch = this.pad ? this.padLift : dragPitchCmd(this.pointerVel.velocityUpPxS);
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
            held.pitchUp || this.padLift > 0.3,
            held.pitchDown || this.padLift < -0.3,
            SIM_DT,
            stab.stallAlphaDeg,
          )!;
          this.followLoop.setPitchRate(stab.pitchRateDegS);
          cmd.pitch = this.followLoop.update(target, (this.curr.alphaRad * 180) / Math.PI, SIM_DT);
        }
      } else {
        cmd.pitch = this.padLift || (held.pitchUp ? 1 : 0) + (held.pitchDown ? -1 : 0);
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
        this.audio.landingEvent(
          e.normalImpactMs,
          e.outcome,
          e.telemarkQuality,
          this.scene.envStats().crowd,
        );
        this.scene.landingKick(e.normalImpactMs, e.outcome === 'fall' || e.outcome === 'crash');
        const { kM, hsM } = this.hillDef();
        this.scene.cheer(crowdCheer(e.outcome, e.distanceM, kM, hsM));
        this.notify();
      } else if (e.kind === 'finish') {
        if (this.rec) {
          this.lastReplay = this.rec.finish({
            distanceM: e.distanceM,
            outcome: e.outcome,
          });
          this.rec = null;
        }
        this.mpAutoSubmit();
        if (this.tour && this.showLevel !== 'off') this.showDueMs = performance.now() + 2500;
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
      distanceM: e.distanceM,
      outcome: e.outcome,
      telemarkQuality: e.telemarkQuality,
      flight,
      avgWindMs: this.flightWindSum / Math.max(1, this.flightWindTicks),
      seed: 2000 + this.jumpIndex,
    };
    // M30: exactly these observables travel with the mp submission — the
    // server recomputes the FIS total from them (never trusts a points claim).
    this.lastScoreClaim = input;
    this.score = computeJumpScore(
      { kM: def.kM, hsM: def.hsM, windFactorHeadMs: def.scoring?.windFactorHeadMs },
      input,
    );
    const entry: JumpRecordEntry = {
      hillId: def.id,
      profileId: this.profileId,
      distanceM: e.distanceM,
      points: this.score.totalPoints,
      outcome: e.outcome,
      tsMs: Date.now(),
      assist: this.assist,
      mode: this.mode,
      ...(this.active().key === OWN_JUMPER ? {} : { jumper: this.active().key }),
      ...(isPlain(this.traitsNow) ? {} : { traits: abilityTag(this.traitsNow) }),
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
      this.holdBack();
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
    const a = athleteById(key);
    return a ? shownName(a, this.names) : this.jumper.name || t('My jumper');
  }

  private refreshPb(): void {
    const def = this.hillDef();
    const all = this.records.load();
    this.pbEntry = bestFor(all, def.id, this.profileId, this.active().key);
    this.hillBest = bestFor(all, def.id, this.profileId);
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
    const windSeed = 1000 + this.jumpIndex;
    const timingErrM = this.takeoffTimingErrS * Math.max(1, this.takeoffExitV);
    const r1 = runJumpOnHill(hill, {
      hillId: hill.id,
      profileId: this.profileId,
      windSeed,
      timingOffsetM: timingErrM,
      abilities: this.traitsNow,
    });
    const ref = runJumpOnHill(hill, {
      hillId: hill.id,
      profileId: this.profileId,
      windSeed,
      abilities: this.traitsNow,
    });
    const calm = runJumpOnHill(hill, {
      hillId: hill.id,
      profileId: this.profileId,
      windSeed,
      windOverride: { baseHeadwindMs: 0, crosswindMs: 0, gustiness: 0 },
      abilities: this.traitsNow,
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
      windAlongMs: wind.alongMs,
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
      career: this.careerView(),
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
      show: this.showView(),
      showDue: this.showDueMs !== null,
      pad: this.pad,
      showLevel: this.showLevel,
      leadM: this.leadM,
      season: this.seasonView(),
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

    if (this.stepShow(dt, now)) {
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
    });
    rec?.seg('hud');
    if (this.frames.length > this.trailSent) {
      this.scene.extendTrail(this.frames, this.trailSent);
      this.trailSent = this.frames.length;
    }

    this.hudAccum += dt;
    if (this.hudAccum >= 0.12) {
      this.hudAccum = 0;
      this.updateLeadLine();
      this.notify();
    }
    this.emitLive();
    this.raf = requestAnimationFrame(this.frame);
    rec?.end();
  };
}
