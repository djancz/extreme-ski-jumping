/**
 * What the engine shows to the outside: the HUD snapshot and its parts, the
 * per-frame channel, the test probe, and the list of game modes.
 */
import type { LandingOutcome, PhaseId, ProfileId, AssistLevel } from '@esj/sim';
import type { JumpScore } from '@esj/scoring';
import type { CameraMode, QualityTier } from '../scene/scene.ts';
import type { Lang } from '../i18n.ts';
import type { ChampId } from './championship.ts';
import type { TeamKind, TeamRole } from './team.ts';
import type { Attribution } from './analysis.ts';
import type { Volumes } from './audio.ts';
import type { BalanceControl, BalanceReading, GustWarning } from './balance.ts';
import type { BindingMap } from './bindings.ts';
import type { ShowLevel, ShowSpeed } from './broadcast.ts';
import type { AchievementRow, RivalryRecord, StandingRow } from './career.ts';
import type { ControlPrefs, TimingBar } from './controls.ts';
import type { DifficultyTier } from './difficulty.ts';
import type { DrillId, DrillVerdict } from './drills.ts';
import type { ExtremeVerdict } from './extreme.ts';
import type { FlightControlMode } from './flight-control.ts';
import type { PadFamily } from './gamepad.ts';
import type { Hand } from './touch.ts';
import type { GhostEntry } from './ghosts.ts';
import type { GraphicsTweaks } from './graphics.ts';
import type { HillGroup } from './hillgroups.ts';
import type { ActiveJumper, AthleteNames, MyJumper } from './my-jumper.ts';
import type { MpSnapshot } from './net.ts';
import type { JumpRecordEntry } from './records.ts';
import type { SandboxParams } from './sandbox.ts';
import type { StatsView } from './stats.ts';
import type { WeatherId } from './weather.ts';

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
    gatePoints: number;
    outcome: string;
  } | null;
  /** Start gates below the top one. */
  gate: number;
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
  | 'daily'
  | 'meet'
  | 'comp'
  | 'tournament'
  | 'season'
  | 'team'
  | 'champ'
  | 'career'
  | 'training'
  | 'extreme'
  | 'sandbox';
export const GAME_MODES: readonly GameMode[] = [
  'quick',
  'daily',
  'meet',
  'comp',
  'tournament',
  'season',
  'team',
  'champ',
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
export const GHOST_MODES: readonly GameMode[] = [
  'quick',
  'daily',
  'training',
  'extreme',
  'sandbox',
];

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
  /** Team events: the row is a nation, and these are its jumpers in order. */
  team?: { name: string; dist: number | null; pts: number | null; isPlayer: boolean }[];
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
  stageIdx: number;
  stageLabel: string;
  hillId: string;
  hillName: string;
  phase: 'playing' | 'eliminated' | 'final';
  bib: number;
  fieldCount: number;
  waiting: number;
  /** No jump of the player in this group: the others are jumping. */
  sitsOut: boolean;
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

/** The start gate as the start card shows it. */
export interface StartGateView {
  /** Gates below the top one: set by the jury, and asked for on top. */
  jury: number;
  request: number;
  max: number;
  /** A competition with a jury, as opposed to a free choice. */
  official: boolean;
  /** Points for the gate of the jury, and for the one asked for, which need `reachM`. */
  juryPoints: number;
  requestPoints: number;
  reachM: number;
  /** Headwind at even distances down the slope, and the corridor of the jury. */
  wind: number[];
  corridor: [number, number];
  /** Traffic light with the seconds left of its green; null = go whenever ready. */
  light: { color: 'red' | 'yellow' | 'green'; leftS: number | null } | null;
  /** Go has been pressed and waits for the green. */
  armed: boolean;
}

/** The daily challenge on the date shown. */
export interface DailyView {
  date: string;
  dateText: string;
  isToday: boolean;
  gate: number;
  left: number;
  attempts: ({ distanceM: number; points: number; outcome: string; isBest: boolean } | null)[];
  /** Own best and the friends', best first. */
  table: {
    name: string;
    nation: string;
    distanceM: number;
    points: number;
    isMe: boolean;
    /** Index for `raceDaily`; null when there is no recording to fly against. */
    race: number | 'me' | null;
  }[];
  streak: number;
  /** Two weeks up to today. */
  calendar: { date: string; points: number | null; shown: boolean }[];
  canShare: boolean;
  /** What came of the last file opened. */
  note: { text: string; good: boolean } | null;
}

/** The three best of a decided event. */
export interface PodiumView {
  event: string;
  isTeam: boolean;
  rows: { place: number; name: string; nation: string; total: number; isMe: boolean }[];
  /** The player's own place when they are not on it. */
  myPlace: number;
}

export interface ChampView {
  id: ChampId;
  name: string;
  hillId: string;
  /** Something has been decided: jumper, team and hill are settled. */
  begun: boolean;
  over: boolean;
  events: {
    name: string;
    hill: string;
    night: boolean;
    state: 'done' | 'now' | 'later';
    winner: string | null;
    myPlace: number | null;
  }[];
  medals: { nation: string; medals: readonly [number, number, number]; isMine: boolean }[];
}

/** Choices for team events, in the menu. */
export interface TeamPrefs {
  kind: TeamKind;
  /** Empty = the nation of the player's jumper. */
  nation: string;
  role: TeamRole;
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
  /** Start gates here and now; null where there are none (rooms, giant hills). */
  startGate: StartGateView | null;
  /** The option itself, wherever the player is. */
  gatesOn: boolean;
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
  volumes: Volumes;
  /** The computer has a voice of its own for the language of the game. */
  voiceAvailable: boolean;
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
  /** The same, or the fingers; null = keyboard and mouse. */
  hand: Hand | null;
  touch: boolean;
  showLevel: ShowLevel;
  /** Distance that takes the lead with the player's next (or current) jump. */
  leadM: number | null;
  season: SeasonView | null;
  champ: ChampView | null;
  /** Set in modes with team events; `nation` is then the one in force. */
  teamPrefs: TeamPrefs | null;
  podium: PodiumView | null;
  daily: DailyView | null;
  /** The event has been decided without a jump of the player's: nothing to go for. */
  eventIdle: boolean;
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

export interface LandingEvent {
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
