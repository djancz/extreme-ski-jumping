import { describe, expect, it } from 'vitest';
import { MatchBook } from './matches.ts';
import type { MpPlayer } from '@esj/net';

const P = (id: string): MpPlayer => ({ id, name: id });
const cell = (distanceM: number, points: number) => ({
  distanceM,
  points,
  outcome: 'telemark',
});

describe('match book (M30 rounds & submissions)', () => {
  it('starts only when the whole roster is ready; first jump is round-1 order', () => {
    const m = new MatchBook();
    m.sync('R1', [P('a'), P('b')]);
    m.ready('R1', 'a');
    expect(m.view('R1', [P('a'), P('b')])?.phase).toBe('waiting');
    expect(m.view('R1', [P('a'), P('b')])?.ready).toEqual(['a']);
    m.ready('R1', 'b');
    const v = m.view('R1', [P('a'), P('b')])!;
    expect(v.phase).toBe('round');
    expect(v.round).toBe(1);
    expect(v.turnId).toBe('a');
  });

  it('refuses submissions out of turn, advances turns and rounds, ends final', () => {
    const m = new MatchBook();
    m.sync('R1', [P('a'), P('b')]);
    m.setRounds('R1', 2);
    m.ready('R1', 'a');
    m.ready('R1', 'b');
    expect(m.submit('R1', 'b', cell(100, 50))).toEqual({ ok: false, error: 'not-your-turn' });
    expect(m.submit('R1', 'a', cell(105.25, 60))).toEqual({ ok: true });
    // b still owes round 1 before the round can flip.
    expect(m.view('R1', [P('a'), P('b')])?.round).toBe(1);
    expect(m.view('R1', [P('a'), P('b')])?.turnId).toBe('b');
    m.submit('R1', 'b', cell(100, 50));
    // Round 2 rotation: b jumps first — nobody always leads off.
    const v = m.view('R1', [P('a'), P('b')])!;
    expect(v.phase).toBe('round');
    expect(v.round).toBe(2);
    expect(v.turnId).toBe('b');
    m.submit('R1', 'b', cell(110, 70));
    m.submit('R1', 'a', cell(98, 40));
    const f = m.view('R1', [P('a'), P('b')])!;
    expect(f.phase).toBe('final');
    expect(f.rows[0]!.name).toBe('b'); // 120 > 100
    expect(f.rows[0]!.total).toBeCloseTo(120);
    expect(f.rows[0]!.entries.map((e) => e?.distanceM)).toEqual([100, 110]);
  });

  it('standings cells are per-player round columns', () => {
    const m = new MatchBook();
    m.sync('R2', [P('x'), P('y')]);
    m.setRounds('R2', 2);
    m.ready('R2', 'x');
    m.ready('R2', 'y');
    // Round order x,y; round 2 rotates to y,x.
    m.submit('R2', 'x', cell(100, 50));
    m.submit('R2', 'y', cell(102, 55));
    m.submit('R2', 'y', cell(104, 60));
    m.submit('R2', 'x', cell(101, 52));
    const f = m.view('R2', [P('x'), P('y')])!;
    const y = f.rows.find((r) => r.playerId === 'y')!;
    const x = f.rows.find((r) => r.playerId === 'x')!;
    expect(y.entries.map((e) => e?.distanceM)).toEqual([102, 104]);
    expect(x.entries.map((e) => e?.distanceM)).toEqual([100, 101]);
    expect(y.total).toBeCloseTo(115);
    expect(x.total).toBeCloseTo(102);
  });

  it('a leaver mid-match hands the turn over; a lone pilot can finish solo', () => {
    const m = new MatchBook();
    m.sync('R3', [P('a'), P('b')]);
    m.ready('R3', 'a');
    m.ready('R3', 'b');
    expect(m.view('R3', [P('a'), P('b')])?.turnId).toBe('a');
    m.sync('R3', [P('a')]); // b disconnected
    const v = m.view('R3', [P('a')])!;
    expect(v.turnId).toBe('a'); // still a's turn — unclaimed work survives
    m.submit('R3', 'a', cell(99, 44));
    expect(m.view('R3', [P('a')])?.phase).toBe('round'); // rounds=3 default
    m.submit('R3', 'a', cell(101, 48));
    m.submit('R3', 'a', cell(103, 52));
    expect(m.view('R3', [P('a')])?.phase).toBe('final');
  });

  it('rematch clears the board but keeps the roster order', () => {
    const m = new MatchBook();
    m.sync('R4', [P('a'), P('b')]);
    m.ready('R4', 'a');
    m.ready('R4', 'b');
    m.submit('R4', 'a', cell(100, 50));
    m.rematch('R4');
    const v = m.view('R4', [P('a'), P('b')])!;
    expect(v.phase).toBe('waiting');
    expect(v.ready).toEqual([]);
    expect(v.rows.every((r) => r.total === 0)).toBe(true);
  });

  it('late joiners append to the order and join the waiting phase', () => {
    const m = new MatchBook();
    m.sync('R5', [P('a')]);
    m.sync('R5', [P('a'), P('c')]);
    m.ready('R5', 'a');
    expect(m.view('R5', [P('a'), P('c')])?.phase).toBe('waiting');
    m.ready('R5', 'c');
    expect(m.view('R5', [P('a'), P('c')])?.phase).toBe('round');
  });
});
