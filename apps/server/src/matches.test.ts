import { describe, expect, it } from 'vitest';
import { MatchBook } from './matches.ts';
import type { MpPlayer } from '@esj/net';

const P = (id: string): MpPlayer => ({ id, name: id });
const cell = (distanceM: number, points: number) => ({
  distanceM,
  points,
  outcome: 'telemark',
  hillId: 'proto-100', // internal-only field (M34); the view strips it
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
    expect(m.submit('R1', 'a', cell(105.25, 60))).toEqual({ ok: true, justFinished: false });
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

  it('recordData files finished matches: standings sorted, every jump with its hill (M34)', () => {
    const m = new MatchBook();
    m.sync('R9', [P('x'), P('y')]);
    m.setRounds('R9', 1);
    m.ready('R9', 'x');
    m.ready('R9', 'y');
    expect(m.submit('R9', 'x', cell(100, 50))).toEqual({ ok: true, justFinished: false });
    // y jumps a DIFFERENT hill — history must know which one.
    expect(m.submit('R9', 'y', { ...cell(102, 55), hillId: 'bergisel-128' })).toEqual({
      ok: true,
      justFinished: true,
    });
    const data = m.recordData('R9', [P('x'), P('y')])!;
    expect(data.rounds).toBe(1);
    expect(data.standings).toEqual([
      { name: 'y', total: 55 },
      { name: 'x', total: 50 },
    ]);
    const yJump = data.jumps.find((j) => j.pilot === 'y')!;
    expect(yJump.hillId).toBe('bergisel-128');
    expect(data.jumps.find((j) => j.pilot === 'x')!.hillId).toBe('proto-100');
    // The wire cell stays plain — the internal hillId never leaks into views.
    const v = m.view('R9', [P('x'), P('y')])!;
    expect(Object.keys(v.rows[0]!.entries[0]!).sort()).toEqual(['distanceM', 'outcome', 'points']);
    // A released seat (name unknown) is skipped, never fabricated.
    expect(m.recordData('R9', [P('x')])!.standings).toEqual([{ name: 'x', total: 50 }]);
    expect(m.recordData('NOPE', [P('x')])).toBeNull();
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

const OFF = (id: string): MpPlayer => ({ id, name: id, connected: false });

describe('disconnect honesty (M32 reconnects)', () => {
  it('a dropout yields their turn, keeps their board, and rejoins rotation', () => {
    const m = new MatchBook();
    m.sync('R', [P('a'), P('b')]);
    m.ready('R', 'a');
    m.ready('R', 'b');
    expect(m.view('R', [P('a'), P('b')])?.turnId).toBe('a');
    m.sync('R', [OFF('a'), P('b')]); // a drops while it is their turn
    const v = m.view('R', [OFF('a'), P('b')])!;
    expect(v.turnId).toBe('b'); // the comp moves past the missing jumper
    m.submit('R', 'b', cell(100, 50));
    const v2 = m.view('R', [OFF('a'), P('b')])!;
    expect(v2.round).toBe(2); // round 1 closed with a skipped (their cell stays empty)
    const aRow = v2.rows.find((r) => r.playerId === 'a')!;
    expect(aRow.entries.map((e) => e?.distanceM ?? null)).toEqual([null, null]);
    expect(aRow.connected).toBe(false);
    // a reclaims the seat mid-match: back in rotation, standings intact.
    m.sync('R', [P('a'), P('b')]);
    expect(m.view('R', [P('a'), P('b')])?.turnId).toBe('b'); // b still owes round 2
    m.submit('R', 'b', cell(104, 60));
    expect(m.view('R', [P('a'), P('b')])?.turnId).toBe('a'); // a still flies round 2
    m.submit('R', 'a', cell(101, 55));
    // Their late round-2 jump lands in the ROUND 2 column, not squeezed into
    // column 1 — cells are keyed by round, so the board never lies.
    const back = m.view('R', [P('a'), P('b')])!;
    const aBack = back.rows.find((r) => r.playerId === 'a')!;
    expect(aBack.entries.map((e) => e?.distanceM ?? null)).toEqual([null, 101, null]);
    expect(aBack.connected).toBeUndefined();
  });

  it('a pilot who returns before the round closes still gets their turn', () => {
    const m = new MatchBook();
    m.sync('R', [P('a'), P('b')]);
    m.ready('R', 'a');
    m.ready('R', 'b');
    m.sync('R', [OFF('a'), P('b')]);
    expect(m.view('R', [OFF('a'), P('b')])?.turnId).toBe('b');
    m.sync('R', [P('a'), P('b')]); // back before round 1 closes
    m.submit('R', 'b', cell(100, 50));
    expect(m.view('R', [P('a'), P('b')])?.round).toBe(1); // round waits for them
    expect(m.view('R', [P('a'), P('b')])?.turnId).toBe('a');
  });

  it('nobody online holds the round open — a dropout never burns rounds', () => {
    const m = new MatchBook();
    m.sync('R', [P('a'), P('b')]);
    m.ready('R', 'a');
    m.ready('R', 'b');
    m.submit('R', 'a', cell(100, 50)); // a played r1, b is mid-turn
    m.sync('R', [P('a'), OFF('b')]); // b drops mid-flight: turn hands back to a
    const v = m.view('R', [P('a'), OFF('b')])!;
    expect(v.turnId).toBe('a');
    m.sync('R', [OFF('a'), OFF('b')]); // and now a drops too
    const held = m.view('R', [OFF('a'), OFF('b')])!;
    expect(held.phase).toBe('waiting');
    expect(held.round).toBe(2); // a's played round 1 counts; round 2 is NOT burned
    m.sync('R', [P('a'), OFF('b')]); // a returns and readies
    m.ready('R', 'a');
    const resume = m.view('R', [P('a'), OFF('b')])!;
    expect(resume.phase).toBe('round');
    expect(resume.round).toBe(2); // resumes exactly where the dropout paused it
    expect(resume.turnId).toBe('a'); // and they still owe that round
  });

  it('a disconnected seat cannot hold the lobby ready-count hostage', () => {
    const m = new MatchBook();
    m.sync('R', [P('a'), P('b'), P('c')]);
    m.ready('R', 'a');
    m.sync('R', [P('a'), OFF('b'), P('c')]);
    m.ready('R', 'c');
    // b never pressed ready and cannot: the two connected pilots start.
    expect(m.view('R', [P('a'), OFF('b'), P('c')])?.phase).toBe('round');
  });
});
