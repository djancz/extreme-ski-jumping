import { describe, expect, it } from 'vitest';
import {
  FOUR_HILLS,
  advanceStage,
  cupTotal,
  fieldCount,
  humanIdx,
  overallBoard,
  playerBib,
  recordHumanJump,
  rivalRun,
  stageBoard,
  stageHillId,
  stageRank,
  startTournament,
  tournamentRoster,
  waitingCount,
  type TourCell,
} from './tournament.ts';
import { recordRival } from './broadcast.ts';

const cell = (points: number): TourCell => ({ distanceM: 130, points, outcome: 'landed' });

describe('tournament roster', () => {
  it('41 athletes: 40 fictional AI in skill order plus YOU last', () => {
    const roster = tournamentRoster('world-cup');
    expect(roster).toHaveLength(FOUR_HILLS.fieldSize + 1);
    expect(roster.filter((a) => !a.isPlayer)).toHaveLength(FOUR_HILLS.fieldSize);
    expect(roster.at(-1)?.isPlayer).toBe(true);
    expect(new Set(roster.map((a) => a.name)).size).toBe(roster.length);
    // Skill ladder: strictly widening timing σ across the AI field.
    const sigmas = roster.slice(0, -1).map((a) => a.timingSigmaM);
    expect(sigmas[0]).toBeLessThan(sigmas[sigmas.length - 1]!);
    // Named M9 bots carry over as the field's recurring faces.
    expect(roster.map((a) => a.name)).toContain('E. Solheim');
    expect(roster.map((a) => a.name)).toContain('J. Duval');
  });

  it('the difficulty tier scales the field (legend σ tighter than club)', () => {
    const club = tournamentRoster('club');
    const legend = tournamentRoster('legend');
    expect(club[10]!.timingSigmaM).toBeGreaterThan(legend[10]!.timingSigmaM);
  });
});

describe('startTournament', () => {
  it('same seed → byte-identical qualification stage', () => {
    const a = startTournament(4242, 'world-cup', 'realistic');
    const b = startTournament(4242, 'world-cup', 'realistic');
    expect(a.bibs).toEqual(b.bibs);
    expect(a.cells).toEqual(b.cells);
  });

  it('another seed draws another bib order', () => {
    const a = startTournament(4242, 'world-cup', 'realistic');
    const b = startTournament(99, 'world-cup', 'realistic');
    expect(a.bibs[0]).not.toEqual(b.bibs[0]);
  });

  it('qualification field is complete and rivals jumped plausible numbers', () => {
    const s = startTournament(7, 'world-cup', 'realistic');
    expect(fieldCount(s)).toBe(FOUR_HILLS.fieldSize + 1);
    for (const row of stageBoard(s, 0)) {
      if (!row.isPlayer) {
        expect(row.cell).not.toBeNull();
        expect(Number.isFinite(row.cell!.points)).toBe(true);
        expect(row.cell!.distanceM).toBeGreaterThan(40);
      }
    }
  });

  it('the field ahead of your bib stands; behind it nobody has jumped yet', () => {
    const s = startTournament(7, 'world-cup', 'realistic');
    const bib = playerBib(s);
    expect(bib).toBeGreaterThanOrEqual(1);
    expect(bib).toBeLessThanOrEqual(FOUR_HILLS.fieldSize + 1);
    s.athletes.forEach((a, i) => {
      if (i === humanIdx(s)) return;
      expect(s.revealed[0]![i]).toBe(s.bibs[0]![i]! < bib);
    });
    expect(waitingCount(s)).toBe(FOUR_HILLS.fieldSize + 1 - bib);
    // No answer sheets leak: hidden rivals occupy the board's tail without cells.
    const board = stageBoard(s, 0);
    expect(board.slice(-waitingCount(s)).every((r) => !r.revealed)).toBe(true);
  });
});

describe('qualification → cut → cup rounds', () => {
  it('a strong jump qualifies to a 30-man cup; a weak one is eliminated honestly', () => {
    const win = startTournament(11, 'world-cup', 'realistic');
    recordHumanJump(win, cell(1e9));
    expect(win.phase).toBe('playing');
    expect(win.qualified).toHaveLength(FOUR_HILLS.cutTo);
    expect(win.qualified).toContain(humanIdx(win));

    const lose = startTournament(11, 'world-cup', 'realistic');
    recordHumanJump(lose, cell(-1e9));
    expect(lose.phase).toBe('eliminated');
    expect(lose.qualified).toHaveLength(FOUR_HILLS.cutTo);
    expect(lose.qualified).not.toContain(humanIdx(lose));
  });

  it('advancing swaps to the cup hill list and cuts the field to 30', () => {
    const s = startTournament(11, 'world-cup', 'realistic');
    recordHumanJump(s, cell(1e9));
    advanceStage(s);
    expect(s.stageIdx).toBe(1);
    expect(stageHillId(s)).toBe(FOUR_HILLS.stageHills[1]);
    expect(fieldCount(s)).toBe(FOUR_HILLS.cutTo);
    // Only qualified athletes own a round-1 cell.
    for (let i = 0; i < s.athletes.length; i++) {
      if (i === humanIdx(s)) continue;
      expect(s.cells[1]![i] !== null).toBe(s.qualified!.includes(i));
    }
  });

  it('one attempt per stage: a second jump in the same stage does not overwrite', () => {
    const s = startTournament(11, 'world-cup', 'realistic');
    recordHumanJump(s, cell(120));
    recordHumanJump(s, cell(999));
    expect(s.cells[0]![humanIdx(s)]!.points).toBe(120);
  });

  it('totals count cup rounds only — never qualification', () => {
    const s = startTournament(11, 'world-cup', 'realistic');
    recordHumanJump(s, cell(100));
    const you = humanIdx(s);
    expect(cupTotal(s, you)).toBe(0); // qualification excluded
    advanceStage(s);
    recordHumanJump(s, cell(200));
    expect(cupTotal(s, you)).toBe(200);
  });

  it('the whole event runs: four cup rounds, FINAL standings sum the rounds', () => {
    const s = startTournament(2026, 'world-cup', 'realistic');
    const pts = [300, 111.5, 88, 120.5, 100]; // qual (comfortably through) + 4 rounds
    for (const p of pts) {
      recordHumanJump(s, cell(p));
      if (s.phase !== 'final') advanceStage(s);
    }
    expect(s.stageIdx).toBe(4);
    expect(stageHillId(s)).toBe('bischofshofen-142');
    expect(s.phase).toBe('final');
    const you = humanIdx(s);
    expect(cupTotal(s, you)).toBeCloseTo(
      pts.slice(1).reduce((a, b) => a + b, 0),
      6,
    );
    const final = overallBoard(s);
    expect(final.length).toBe(FOUR_HILLS.cutTo);
    expect(final[0]!.total).toBeGreaterThanOrEqual(final.at(-1)!.total);
    const myRow = final.find((r) => r.isPlayer)!;
    expect(stageRank(s, s.stageIdx, you)).not.toBeNull();
    // Aggregate = per-round cell sums for a rival too (all cells are on disk).
    const rival = s.qualified!.find((i) => i !== you)!;
    const expected = [1, 2, 3, 4].map((st) => s.cells[st]?.[rival]?.points ?? 0);
    expect(cupTotal(s, rival)).toBeCloseTo(
      expected.reduce((a, b) => a + b, 0),
      6,
    );
    expect(myRow.total).toBeCloseTo(cupTotal(s, you), 6);
  });
});

describe('start order', () => {
  it('reverse order goes by the sum of all rounds, not by the last one', () => {
    const s = startTournament(7, 'world-cup', 'sport', {
      field: 'men',
      format: {
        ...FOUR_HILLS,
        stageHills: ['liberec-136', 'liberec-136', 'liberec-136'],
        qualifies: false,
        order: 'reverse',
        fieldSize: 12,
        cutTo: 13,
      },
    });
    const you = humanIdx(s);
    recordHumanJump(s, cell(400));
    advanceStage(s);
    recordHumanJump(s, cell(1));
    advanceStage(s);
    const sums = s.athletes.map((_, i) => s.cells[0]![i]!.points + s.cells[1]![i]!.points);
    const order = sums.map((_, i) => i).sort((a, b) => s.bibs[2]![b]! - s.bibs[2]![a]!);
    for (let i = 1; i < order.length; i++)
      expect(sums[order[i - 1]!]).toBeGreaterThanOrEqual(sums[order[i]!]!);
    // Last in round two, yet leading overall: the player closes the event.
    expect(s.bibs[2]![you]).toBe(s.athletes.length);
  });
});

describe('with start gates', () => {
  const start = (gates: boolean, seed = 11) =>
    startTournament(seed, 'world-cup', 'sport', { field: 'men', gates });

  it('off, nobody starts anywhere but at the top', () => {
    const s = start(false);
    expect(s.starts[0]!.every((q) => q === null)).toBe(true);
    expect(rivalRun(s, 0, 0).start).toBeUndefined();
  });

  it('gives everybody a gate and a wind, and the best a coach', () => {
    const s = start(true);
    expect(JSON.stringify(start(true))).toBe(JSON.stringify(s));
    expect(s.starts[0]!.every((q) => q !== null)).toBe(true);
    // The player's gate is the jury's; what they ask for is up to them.
    expect(s.starts[0]![humanIdx(s)]!.request).toBe(0);
    let asked = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const starts = start(true, seed).starts[0]!;
      asked += starts.filter((q) => q!.request > 0).length;
      expect(starts.slice(20, 40).every((q) => q!.request === 0)).toBe(true);
    }
    expect(asked).toBeGreaterThan(0);
  });

  it('shows on the air the very jump that stands on the board', () => {
    const s = start(true);
    for (const idx of [0, 5, 30]) {
      const run = rivalRun(s, 0, idx);
      expect(run.start!.gate).toBe(run.gate.gate + run.gate.request);
      const again = recordRival(s, idx);
      expect(again.score!.totalPoints).toBe(s.cells[0]![idx]!.points);
      expect(again.file.header.distanceM).toBe(s.cells[0]![idx]!.distanceM);
    }
  });
});
