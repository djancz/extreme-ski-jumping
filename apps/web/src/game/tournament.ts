import type { Abilities, ProfileId, StartConditions } from '@esj/sim';
import { runJumpOnHill, type JumpResult } from '@esj/headless';
import { getHill } from '@esj/hills';
import { createRng, type Rng } from '@esj/shared';
import { scaleBots, type DifficultyTier } from './difficulty.ts';
import { BOTS, scoreJumpResult, type BotDef } from './meet.ts';
import { cupField, type FieldKind } from './rivals.ts';
import {
  coachRequest,
  conditionsOf,
  forejumpersM,
  hasStartGates,
  Jury,
  TOP_GATE,
  type StartGates,
} from './start-gate.ts';
import { msg, t } from '../i18n.ts';

/**
 * M36 — tournament engine v1 (ADR-0015): one complete Four-Hills-style event.
 * A qualification round cuts a 41-starter field (40 AI + you) to 30, then
 * four cup rounds run on Oberstdorf, Garmisch, Innsbruck and Bischofshofen;
 * aggregate standings are the FIS-point sums of the CUP rounds only — exactly
 * how the real Four Hills works (qualification only decides who lines up).
 *
 * Deliberate compressions of the real FIS format, stated honestly: one
 * qualification (the real event qualifies before every hill), a fixed 41-man
 * field, and seed-drawn bib order (the real cup uses rolling start-list
 * rules). These are format choices, not physics fakes: every AI jump is a
 * real simulation through @esj/sim and scored by @esj/scoring, so any
 * standing here is re-computable headless (ADR-0015 consequence).
 *
 * Provenance: AI skill is the measured keyboard-human σ ladder (physics.md
 * §anchors) — elite σ extrapolated from BOTS toward a
 * club tail; approximated athlete skill, never presented as a real athlete.
 * All competitors are invented: the older circuit below, or the World Cup field
 * of `@esj/athletes` (rivals.ts). Difficulty tiers scale the whole field via
 * difficulty.ts.
 *
 * The same machine runs a World Cup weekend (Phase 14): its first round counts
 * and cuts the field, and the second starts in reverse order of the first. Team
 * events (Phase 19) are the same again, one group of a round at a time: `teams`
 * says who jumps together, team.ts puts them together.
 */

export type TournamentProfile = ProfileId;

export interface TournamentFormat {
  id: string;
  name: string;
  /** One hill per stage; stage 0 cuts the field, everybody jumps once a stage. */
  stageHills: readonly string[];
  /** Stage 0 only decides who goes on (qualification); false = its points count. */
  qualifies: boolean;
  /** Start order after the cut: drawn, or the reverse of the standings so far. */
  order: 'drawn' | 'reverse';
  /** AI starters; the human joins the field on top of this count. */
  fieldSize: number;
  /** Qualification rank cut: top N advance (human among them). */
  cutTo: number;
}

export const FOUR_HILLS: TournamentFormat = {
  id: 'four-hills',
  name: msg('Four Hills Tournament'),
  stageHills: [
    'oberstdorf-137', // qualification
    'oberstdorf-137', // cup round 1
    'garmisch-142', // cup round 2
    'innsbruck-128', // cup round 3
    'bischofshofen-142', // cup round 4
  ],
  qualifies: true,
  order: 'drawn',
  fieldSize: 40,
  cutTo: 30,
};

export interface TourCell {
  distanceM: number;
  points: number;
  outcome: string;
}

export type TourPhase = 'playing' | 'eliminated' | 'final';

export interface TourAthlete {
  id: string;
  name: string;
  country: string;
  isPlayer: boolean;
  /** Pre-tier skill — scaleBots applies the difficulty axis afterwards. */
  timingSigmaM: number;
  alphaSigmaDeg: number;
  telemarkSkipChance: number;
  /** World Cup field: who they are and what they can do. */
  athleteId?: string;
  abilities?: Abilities;
}

export interface TourState {
  format: TournamentFormat;
  seed: number;
  difficulty: DifficultyTier;
  profileId: TournamentProfile;
  /** Player's place in the standings behind the start order (reverse order). */
  playerSeedPlace: number;
  /** Roster order is skill order (elite first); last row is always YOU. */
  athletes: TourAthlete[];
  /** 0 = qualification, 1..4 = cup rounds. */
  stageIdx: number;
  phase: TourPhase;
  /** cells[stage][athleteIdx]; null until jumped. */
  cells: (TourCell | null)[][];
  /** revealed[stage][athleteIdx]: rivals with a later bib than yours are
   *  hidden until you have jumped — you compete against the field, not a
   *  pre-read answer sheet. */
  revealed: boolean[][];
  /** bibs[stage][athleteIdx], 1-based, drawn per stage from the seed. */
  bibs: number[][];
  /** starts[stage][athleteIdx]; absent for a round without start gates. */
  starts: (StartGates | null)[][];
  /** Jury and coaches are at work (Phase 18). */
  gates: boolean;
  /** Athlete indices advancing past qualification (you included); null until the cut. */
  qualified: number[] | null;
  /** Team event: who jumps together. Absent in individual ones. */
  teams?: TeamSetup;
}

export interface Team {
  nation: string;
  /** Athlete indices by group, in the order they jump. */
  members: readonly number[];
}

/** A team event: a stage is one group of one round, with one jumper of every team. */
export interface TeamSetup {
  /** Jumpers per team, which is the number of groups in a round. */
  size: number;
  /** Teams that go on after each round but the last. */
  cuts: readonly number[];
  /** In order of the nations' strength, the best first. */
  teams: readonly Team[];
  /** The team of the player. */
  mine: number;
  /** Groups the player jumps in: one of them, or all. */
  turns: readonly number[];
}

export const NOBODY = -1;

/** The player's row in a stage; `NOBODY` in a group of a team event they sit out. */
export function humanIdx(s: TourState, stage = s.stageIdx): number {
  const t = s.teams;
  if (!t) return s.athletes.length - 1;
  const group = stage % t.size;
  return t.turns.includes(group) ? t.teams[t.mine]!.members[group]! : NOBODY;
}

/** Team of an athlete; only in team events. */
export function teamOf(s: TourState, idx: number): number {
  return s.teams!.teams.findIndex((t) => t.members.includes(idx));
}

// ── field roster ────────────────────────────────────────────────────────────

/** Slot (skill rank) each named M9 bot holds in the 40-man ladder. */
const NAMED_SLOTS: ReadonlyMap<number, (typeof BOTS)[number]> = new Map([
  [0, BOTS[0]!], // E. Solheim — elite anchor
  [3, BOTS[1]!], // K. Aaltonen
  [9, BOTS[2]!], // M. Novák
  [16, BOTS[3]!], // T. Gruber
  [25, BOTS[4]!], // J. Duval
]);

/** Fictional fillers, stable across tournaments (a recurring AI circuit —
 *  the rivalry seeds M38 hangs off). None are real athletes. */
const FILLER: readonly { name: string; country: string }[] = [
  { name: 'R. Bjørnvik', country: 'NOR' },
  { name: 'A. Sørland', country: 'NOR' },
  { name: 'O. Hovin', country: 'NOR' },
  { name: 'T. Ørdevik', country: 'NOR' },
  { name: 'S. Ringvoll', country: 'NOR' },
  { name: 'J. Malmqvall', country: 'SWE' },
  { name: 'V. Kvistholm', country: 'SWE' },
  { name: 'E. Redigh', country: 'SWE' },
  { name: 'F. Nyblom', country: 'SWE' },
  { name: 'M. Taival', country: 'FIN' },
  { name: 'E. Harjula', country: 'FIN' },
  { name: 'L. Aarnio', country: 'FIN' },
  { name: 'K. Vuorela', country: 'FIN' },
  { name: 'G. Bjarnarson', country: 'ISL' },
  { name: 'H. Fannar', country: 'ISL' },
  { name: 'P. Bruun', country: 'DEN' },
  { name: 'M. Kragh', country: 'DEN' },
  { name: 'W. Zawada', country: 'POL' },
  { name: 'Z. Wrona', country: 'POL' },
  { name: 'P. Holub', country: 'CZE' },
  { name: 'J. Kroupa', country: 'CZE' },
  { name: 'R. Hruška', country: 'SVK' },
  { name: 'V. Ďurčo', country: 'SVK' },
  { name: 'F. Pointacher', country: 'AUT' },
  { name: 'G. Hartl', country: 'AUT' },
  { name: 'K. Amstalden', country: 'SUI' },
  { name: 'U. Baumann', country: 'SUI' },
  { name: 'T. Reislacher', country: 'GER' },
  { name: 'B. Hundhammer', country: 'GER' },
  { name: 'N. Bergerault', country: 'FRA' },
  { name: 'L. Marandeau', country: 'FRA' },
  { name: 'M. Zandonadi', country: 'ITA' },
  { name: 'G. Fabbro', country: 'ITA' },
  { name: 'T. Perhinek', country: 'SLO' },
  { name: 'J. Bukovšek', country: 'SLO' },
  { name: 'Y. Suganami', country: 'JPN' },
  { name: 'H. Morikawa', country: 'JPN' },
  { name: 'C. Brackett', country: 'USA' },
  { name: 'W. Doyle', country: 'USA' },
  { name: 'A. Turebayev', country: 'KAZ' },
];

/**
 * Skill of ladder slot i (0 = elite): timing σ interpolates the measured
 * 0.7 m elite anchor out to a 6.5 m club tail — beyond the raw BOTS ladder's
 * 4.4 m so a 40-man field has real depth; α noise and telemark-skip rates
 * widen the same way. Approximated skill distributions, labelled as AI in
 * the UI wherever shown (ADR-0015 honesty rule).
 */
function slotSkill(i: number): {
  timingSigmaM: number;
  alphaSigmaDeg: number;
  telemarkSkipChance: number;
} {
  const f = i / (FOUR_HILLS.fieldSize - 1);
  return {
    timingSigmaM: 0.7 + f * 5.8,
    alphaSigmaDeg: 1.0 + f * 2.6,
    telemarkSkipChance: i < 20 ? 0 : ((i - 20) / (FOUR_HILLS.fieldSize - 21)) * 0.45,
  };
}

/** The older invented circuit: named bots at their ladder slots, fillers between. */
function classicField(): BotDef[] {
  let fillerAt = 0;
  return Array.from({ length: FOUR_HILLS.fieldSize }, (_, i) => {
    const named = NAMED_SLOTS.get(i);
    if (named)
      return {
        name: named.name,
        country: named.country,
        ...slotSkill(i),
        timingSigmaM: named.timingSigmaM,
      };
    const f = FILLER[fillerAt++ % FILLER.length]!;
    return { name: f.name, country: f.country, ...slotSkill(i) };
  });
}

/** Full field: AI athletes in skill order + the player row last. Pure. */
export function tournamentRoster(
  difficulty: DifficultyTier,
  kind: FieldKind = 'classic',
  /** Athlete the player jumps as; not in the field a second time. */
  taken: string | null = null,
  size = FOUR_HILLS.fieldSize,
): TourAthlete[] {
  const raw = kind === 'classic' ? classicField() : cupField(kind, taken, size);
  const athletes: TourAthlete[] = scaleBots(difficulty, raw).map((b, i) => ({
    id: `ai-${i}`,
    name: b.name,
    country: b.country,
    isPlayer: false,
    timingSigmaM: b.timingSigmaM,
    alphaSigmaDeg: b.alphaSigmaDeg,
    telemarkSkipChance: b.telemarkSkipChance,
    ...(b.athleteId ? { athleteId: b.athleteId } : {}),
    ...(b.abilities ? { abilities: b.abilities } : {}),
  }));
  athletes.push({
    id: 'you',
    name: 'YOU',
    country: '',
    isPlayer: true,
    timingSigmaM: 0,
    alphaSigmaDeg: 0,
    telemarkSkipChance: 0,
  });
  return athletes;
}

// ── stage machine (pure) ────────────────────────────────────────────────────

function shuffle<T>(arr: readonly T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = a[i]!;
    a[i] = a[j]!;
    a[j] = tmp;
  }
  return a;
}

/** Independent per-(seed,stage,bib) stream — fresh wind and judges every
 *  round, yet byte-reproducible for a given tournament seed. */
function stageSeed(seed: number, stageIdx: number, slot: number): number {
  return (
    (Math.imul(seed ^ 0x9e3779b9, 100003) ^
      Math.imul(stageIdx + 1, 7919) ^
      Math.imul(slot, 131)) >>>
    0
  );
}

/** Every rival jump for one stage, computed up front (~1 ms each) but
 *  revealed only by bib order: the field ahead of you stands, the field
 *  behind you hasn't jumped yet as far as your turn is concerned. */
function prepareStage(s: TourState, stageIdx: number): void {
  const you = humanIdx(s, stageIdx);
  const hill = getHill(s.format.stageHills[stageIdx]!);
  const order = s.teams ? groupOrder(s, stageIdx) : fieldOrder(s, stageIdx);
  const bibs = new Array<number>(s.athletes.length).fill(0);
  order.forEach((idx, i) => (bibs[idx] = i + 1));
  const playerBib = you === NOBODY ? Infinity : bibs[you]!;
  const cells: (TourCell | null)[] = new Array(s.athletes.length).fill(null);
  const revealed: boolean[] = new Array(s.athletes.length).fill(false);
  const starts: (StartGates | null)[] = new Array(s.athletes.length).fill(null);
  s.starts[stageIdx] = starts;
  s.bibs[stageIdx] = bibs;
  const jury =
    s.gates && hasStartGates(hill)
      ? new Jury(hill, forejumpersM(hill, s.profileId, stageSeed(s.seed, stageIdx, 977)))
      : null;
  // In start order: the jury decides on what it has seen so far.
  for (const idx of order) {
    if (jury) starts[idx] = { jury: jury.now, request: 0 };
    if (idx === you) {
      continue;
    }
    const a = s.athletes[idx]!;
    if (jury) starts[idx]!.request = requestOf(s, stageIdx, idx);
    const r = flyRival(s, stageIdx, idx);
    jury?.saw(r.distanceM);
    const score = scoreJumpResult(
      hill,
      r,
      stageSeed(s.seed, stageIdx, bibs[idx]! * 3 + 2),
      startOf(s, stageIdx, idx),
    );
    if (!Number.isFinite(r.distanceM) || !Number.isFinite(score.totalPoints)) {
      throw new Error(
        `tournament: non-finite rival result (${a.name}, ${hill.id}, bib ${bibs[idx]})`,
      );
    }
    cells[idx] = { distanceM: r.distanceM, points: score.totalPoints, outcome: r.outcome };
    revealed[idx] = bibs[idx]! < playerBib;
  }
  s.cells[stageIdx] = cells;
  s.revealed[stageIdx] = revealed;
}

/** Start of an athlete in a stage; from the top gate where there are none. */
export function startOf(s: TourState, stageIdx: number, idx: number): StartGates {
  return s.starts[stageIdx]?.[idx] ?? TOP_GATE;
}

/** One jump of a rival, the same every time it is asked for. */
function flyRival(s: TourState, stageIdx: number, idx: number, trial = false): JumpResult {
  const run = rivalRun(s, stageIdx, idx);
  const a = run.athlete;
  return runJumpOnHill(getHill(run.hillId), {
    hillId: run.hillId,
    profileId: s.profileId,
    seed: trial ? run.seed ^ 0x5a5a5a : run.seed,
    windSeed: trial ? run.windSeed ^ 0x5a5a5a : run.windSeed,
    skill: {
      timingSigmaM: a.timingSigmaM,
      alphaSigmaDeg: a.alphaSigmaDeg,
      telemarkSkipChance: a.telemarkSkipChance,
    },
    abilities: a.abilities,
    start: run.start,
  });
}

/** The better third have a coach who watches the trial jump and may ask for less inrun. */
function requestOf(s: TourState, stageIdx: number, idx: number): number {
  // Strength is the place in the roster, or in a team event the timing of the push.
  const strong = s.teams ? s.athletes[idx]!.timingSigmaM < 2.6 : idx < s.athletes.length / 3;
  if (!strong) return 0;
  const trial = flyRival(s, stageIdx, idx, true);
  return trial.outcome === 'fall' || trial.outcome === 'crash'
    ? 0
    : coachRequest(getHill(s.format.stageHills[stageIdx]!), trial.distanceM);
}

function fieldOrder(s: TourState, stageIdx: number): number[] {
  const you = humanIdx(s, stageIdx);
  const field =
    stageIdx === 0
      ? s.athletes.map((_, i) => i).filter((i) => i !== you)
      : (s.qualified ?? []).filter((i) => i !== you);
  // Reverse order: the best so far starts last. In stage 0 the field stands in
  // order of strength, and the player keeps the place given at the start.
  return s.format.order === 'drawn'
    ? shuffle([...field, you], createRng(stageSeed(s.seed, stageIdx, 991)))
    : stageIdx === 0
      ? startList(field, you, s.playerSeedPlace)
      : standingBefore(s, stageIdx).reverse();
}

/** One group of a team event: the weakest nation first in the first round, then in
 *  reverse order of the standing, drawn up again before every group (as FIS does). */
function groupOrder(s: TourState, stageIdx: number): number[] {
  const { size, teams } = s.teams!;
  const group = stageIdx % size;
  const teamsIn = teams.map((_, t) => t).filter((t) => inEvent(s, teams[t]!.members[group]!));
  if (stageIdx >= size) {
    const total = (t: number): number => pointsBefore(s, teams[t]!.members[0]!, stageIdx);
    teamsIn.sort((a, b) => total(b) - total(a) || a - b);
  }
  return teamsIn.reverse().map((t) => teams[t]!.members[group]!);
}

const inEvent = (s: TourState, idx: number): boolean =>
  s.qualified === null || s.qualified.includes(idx);

/** Points an entry (an athlete, or their whole team) has from the stages before one.
 *  A qualification does not count. */
export function pointsBefore(s: TourState, idx: number, stageIdx: number): number {
  const who = s.teams ? s.teams.teams[teamOf(s, idx)]!.members : [idx];
  let sum = 0;
  for (let st = s.format.qualifies ? 1 : 0; st < stageIdx; st++)
    for (const i of who) sum += s.cells[st]?.[i]?.points ?? 0;
  return sum;
}

/** Those still in it, best first, by everything that counted before a stage;
 *  after a qualification alone, by the qualification. */
function standingBefore(s: TourState, stageIdx: number): number[] {
  const first = s.format.qualifies ? 1 : 0;
  const last = rankedStage(s, stageIdx - 1).filter((i) => s.qualified!.includes(i));
  if (stageIdx <= first) return last;
  const total = (i: number): number => pointsBefore(s, i, stageIdx);
  const place = new Map(last.map((i, at) => [i, at]));
  return last.sort((a, b) => total(b) - total(a) || place.get(a)! - place.get(b)!);
}

/** Weakest first, with the player at their place of the standings (1 = leader). */
function startList(field: number[], you: number, place: number): number[] {
  const byRank = [...field];
  byRank.splice(Math.min(byRank.length, Math.max(0, place - 1)), 0, you);
  return byRank.reverse();
}

export interface TournamentOptions {
  format?: TournamentFormat;
  field?: FieldKind;
  taken?: string | null;
  /** Roster in order of strength, when somebody else has put it together. */
  athletes?: TourAthlete[];
  /** Place in the standings that sets the player's start number. */
  playerSeedPlace?: number;
  /** Makes it a team event; `athletes` then holds the members of all teams. */
  teams?: TeamSetup;
  /** With a jury that moves the start gate; off, every run starts from the top. */
  gates?: boolean;
}

/** What a rival's recorded jump needs to be flown again for the viewers. */
export function rivalRun(
  s: TourState,
  stageIdx: number,
  idx: number,
): {
  hillId: string;
  seed: number;
  windSeed: number;
  judgeSeed: number;
  athlete: TourAthlete;
  gates: StartGates;
  start?: StartConditions;
} {
  const bib = s.bibs[stageIdx]![idx]!;
  const gates = startOf(s, stageIdx, idx);
  return {
    gates,
    ...(s.starts[stageIdx]?.[idx] ? { start: conditionsOf(gates) } : {}),
    hillId: s.format.stageHills[stageIdx]!,
    seed: stageSeed(s.seed, stageIdx, bib * 3),
    windSeed: stageSeed(s.seed, stageIdx, bib * 3 + 1),
    judgeSeed: stageSeed(s.seed, stageIdx, bib * 3 + 2),
    athlete: s.athletes[idx]!,
  };
}

export function startTournament(
  seed: number,
  difficulty: DifficultyTier,
  profileId: TournamentProfile,
  o: TournamentOptions = {},
): TourState {
  const format = o.format ?? FOUR_HILLS;
  const s: TourState = {
    format,
    playerSeedPlace: o.playerSeedPlace ?? 1,
    seed,
    difficulty,
    profileId,
    athletes:
      o.athletes ?? tournamentRoster(difficulty, o.field, o.taken ?? null, format.fieldSize),
    stageIdx: 0,
    phase: 'playing',
    cells: [],
    revealed: [],
    bibs: [],
    starts: [],
    gates: o.gates ?? false,
    ...(o.teams ? { teams: o.teams } : {}),
    qualified: null,
  };
  prepareStage(s, 0);
  return s;
}

/** Stage standings over revealed cells: points desc, bib as stable tie-break. */
function rankedStage(s: TourState, stage: number): number[] {
  return s.athletes
    .map((_, i) => i)
    .filter((i) => s.cells[stage]?.[i])
    .sort(
      (a, b) =>
        (s.cells[stage]?.[b]?.points ?? -1e9) - (s.cells[stage]?.[a]?.points ?? -1e9) ||
        (s.bibs[stage]?.[a] ?? 0) - (s.bibs[stage]?.[b] ?? 0),
    );
}

/** One attempt per stage: your landing lands the cell, reveals the rivals
 *  still to jump, and resolves the stage (qualifying cut / event final). */
export function recordHumanJump(s: TourState, cell: TourCell): void {
  const cells = s.cells[s.stageIdx];
  const you = humanIdx(s);
  if (!cells || you === NOBODY || cells[you]) return;
  cells[you] = cell;
  closeStage(s);
}

/** Everybody has jumped: reveal it all and decide who goes on. In a group without the
 *  player this is called when it has been watched, or skipped. */
export function closeStage(s: TourState): void {
  const stage = s.stageIdx;
  s.revealed[stage]!.fill(true);
  if (s.teams) {
    closeGroup(s, s.teams);
  } else if (stage === 0) {
    s.qualified = rankedStage(s, 0).slice(0, s.format.cutTo);
    s.phase = s.qualified.includes(humanIdx(s)) ? 'playing' : 'eliminated';
  } else if (stage === s.format.stageHills.length - 1) {
    s.phase = 'final';
  }
}

function closeGroup(s: TourState, t: TeamSetup): void {
  if (s.stageIdx === s.format.stageHills.length - 1) {
    s.phase = 'final';
    return;
  }
  if ((s.stageIdx + 1) % t.size !== 0) return;
  const round = (s.stageIdx + 1) / t.size;
  const left = t.teams.map((_, i) => i).filter((i) => inEvent(s, t.teams[i]!.members[0]!));
  const total = (i: number): number => pointsBefore(s, t.teams[i]!.members[0]!, s.stageIdx + 1);
  const on = left
    .sort((a, b) => total(b) - total(a) || a - b)
    .slice(0, t.cuts[round - 1] ?? left.length);
  s.qualified = on.flatMap((i) => [...t.teams[i]!.members]);
  if (!on.includes(t.mine)) s.phase = 'eliminated';
}

/** R after a scored stage moves the event on (engine calls this with the
 *  restart, so the hill swap happens before the new sim is built). */
export function advanceStage(s: TourState): void {
  if (s.phase !== 'playing') return;
  const you = humanIdx(s);
  if (you === NOBODY ? !s.revealed[s.stageIdx]?.every(Boolean) : !s.cells[s.stageIdx]?.[you])
    return;
  s.stageIdx += 1;
  prepareStage(s, s.stageIdx);
}

/** The rest of an event the player is out of: a copy with every stage jumped. */
export function playOut(s: TourState): TourState {
  const c = structuredClone(s);
  while (c.stageIdx < c.format.stageHills.length - 1) {
    c.stageIdx += 1;
    prepareStage(c, c.stageIdx);
    c.revealed[c.stageIdx]!.fill(true);
    if (c.teams) closeGroup(c, c.teams);
  }
  return c;
}

// ── board views ─────────────────────────────────────────────────────────────

export interface TourRow {
  idx: number;
  name: string;
  athleteId?: string;
  country: string;
  isPlayer: boolean;
  bib: number;
  /** null while the athlete owes this stage's jump. */
  cell: TourCell | null;
  revealed: boolean;
  /** Point sum so far (a qualification excluded, as in the real
   *  format; cells not yet revealed never leak into totals). */
  total: number;
}

export function cupTotal(s: TourState, idx: number): number {
  let sum = pointsBefore(s, idx, s.stageIdx);
  if (s.format.qualifies && s.stageIdx === 0) return sum;
  const who = s.teams ? s.teams.teams[teamOf(s, idx)]!.members : [idx];
  for (const i of who)
    if (s.revealed[s.stageIdx]?.[i]) sum += s.cells[s.stageIdx]?.[i]?.points ?? 0;
  return sum;
}

function rowOf(s: TourState, stage: number, idx: number): TourRow {
  const a = s.athletes[idx]!;
  return {
    idx,
    name: a.name,
    ...(a.athleteId ? { athleteId: a.athleteId } : {}),
    country: a.country,
    isPlayer: a.isPlayer,
    bib: s.bibs[stage]?.[idx] ?? 0,
    cell: s.cells[stage]?.[idx] ?? null,
    revealed: !!s.revealed[stage]?.[idx],
    total: cupTotal(s, idx),
  };
}

/** Current-stage board: revealed athletes ranked, still-waiting rivals
 *  listed after them in bib order (no results shown for them). */
export function stageBoard(s: TourState, stage = s.stageIdx): TourRow[] {
  const rows = s.athletes.map((_, i) => rowOf(s, stage, i));
  const jumped = rows
    .filter((r) => r.revealed)
    .sort((x, y) => (y.cell?.points ?? -1e9) - (x.cell?.points ?? -1e9) || x.bib - y.bib);
  const waiting = rows.filter((r) => !r.revealed).sort((x, y) => x.bib - y.bib);
  return [...jumped, ...waiting];
}

/** Aggregate cup standings among the qualified field (points desc). */
export function overallBoard(s: TourState): TourRow[] {
  const ids = s.qualified ?? [];
  return ids.map((i) => rowOf(s, s.stageIdx, i)).sort((x, y) => y.total - x.total || x.bib - y.bib);
}

/** 1-based rank of an athlete among the revealed part of a stage, or null
 *  while they owe the jump. Before you jump this is the field-only count;
 *  once scored it is your provisional-or-final stage rank. */
export function stageRank(s: TourState, stage: number, idx: number): number | null {
  const cell = s.cells[stage]?.[idx];
  if (!cell) return null;
  let rank = 1;
  for (let i = 0; i < s.athletes.length; i++) {
    if (i === idx || !s.cells[stage]?.[i] || !s.revealed[stage]?.[i]) continue;
    if (s.cells[stage][i]!.points > cell.points) rank++;
  }
  return rank;
}

export function humanRank(s: TourState): number | null {
  return stageRank(s, s.stageIdx, humanIdx(s));
}

export function waitingCount(s: TourState): number {
  const you = humanIdx(s);
  const bibs = s.bibs[s.stageIdx];
  return s.revealed[s.stageIdx]?.filter((r, i) => !r && i !== you && bibs?.[i]).length ?? 0;
}

/** Starters in the current stage (you included). */
export function fieldCount(s: TourState): number {
  if (s.teams) return s.bibs[s.stageIdx]!.filter((b) => b > 0).length;
  return s.stageIdx === 0 ? s.athletes.length : (s.qualified?.length ?? 0);
}

export function playerBib(s: TourState): number {
  return s.bibs[s.stageIdx]?.[humanIdx(s)] ?? 0;
}

export function stageLabel(s: TourState): string {
  if (s.teams)
    return t('Round {i} · group {g}/{all}', {
      i: Math.floor(s.stageIdx / s.teams.size) + 1,
      g: (s.stageIdx % s.teams.size) + 1,
      all: s.teams.size,
    });
  if (!s.format.qualifies) return t('Round {i}', { i: s.stageIdx + 1 });
  return s.stageIdx === 0 ? t('Qualification') : t('Cup round {i}/4', { i: s.stageIdx });
}

export function stageHillId(s: TourState): string {
  return s.format.stageHills[s.stageIdx]!;
}
