import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS, MAX_SPECTATORS, RoomBook } from './rooms.ts';

const names = (book: RoomBook, code: string) => ({
  players: book.snapshot(code)?.players.map((p) => p.name) ?? [],
  spectators: book.snapshot(code)?.spectators.map((p) => p.name) ?? [],
});

describe('room book (esj-mp-v1 lobby + M32 seats)', () => {
  it('create registers the host seat; connections report seat identity', () => {
    const b = new RoomBook();
    expect(b.create('c1', 'Aino', 'K7MQP', 's1')).toEqual({ ok: true, code: 'K7MQP' });
    expect(names(b, 'K7MQP')).toEqual({ players: ['Aino'], spectators: [] });
    expect(b.roomOf('c1')).toBe('K7MQP');
    expect(b.seatOf('c1')).toBe('s1');
    expect(b.sessionOf('c1')).toBe('s1');
    expect(b.connections('K7MQP')).toEqual([{ connId: 'c1', youId: 's1', session: 's1' }]);
  });

  it('codes are case-normalized; unknown rooms and bad codes fail cleanly', () => {
    const b = new RoomBook();
    b.create('c1', 'Aino', 'K7MQP', 's1');
    expect(b.join('c2', 'Bo', 'k7mqp', 's2')).toEqual({ ok: true, code: 'K7MQP' });
    expect(b.join('c3', 'Eve', 'ZZZZZ', 's3')).toEqual({ ok: false, error: 'unknown-room' });
    expect(b.create('c4', 'Dee', 'AB0DE', 's4')).toEqual({ ok: false, error: 'room-full' }); // bad format
  });

  it('join keeps join order, full player slots overflow to spectators', () => {
    const b = new RoomBook();
    b.create('c1', 'P1', 'K7MQP', 's1');
    for (let i = 2; i <= MAX_PLAYERS; i++) b.join(`c${i}`, `P${i}`, 'K7MQP', `s${i}`);
    expect(b.join('c9', 'Late', 'K7MQP', 's9')).toEqual({ ok: true, code: 'K7MQP' });
    const s = names(b, 'K7MQP');
    expect(s.players).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']);
    expect(s.spectators).toEqual(['Late']);
    // Overflow joiners are ephemeral spectators: no session, connId identity.
    expect(b.sessionOf('c9')).toBeNull();
    expect(b.seatOf('c9')).toBe('c9');
  });

  it('spectator joins never take player slots, and both rosters cap', () => {
    const b = new RoomBook();
    b.create('c1', 'Host', 'K7MQP', 's1');
    expect(b.joinSpectator('c2', 'Watcher', 'K7MQP')).toEqual({ ok: true, code: 'K7MQP' });
    expect(names(b, 'K7MQP')).toEqual({ players: ['Host'], spectators: ['Watcher'] });
    for (let i = 3; i < 3 + MAX_SPECTATORS; i++) b.joinSpectator(`c${i}`, `W${i}`, 'K7MQP');
    expect(b.joinSpectator('c99', 'Crowded', 'K7MQP')).toEqual({ ok: false, error: 'room-full' });
  });

  it('one connection, one room: double entry is rejected, leave releases the seat', () => {
    const b = new RoomBook();
    b.create('c1', 'Aino', 'K7MQP', 's1');
    expect(b.join('c1', 'Aino', 'K7MQP', 'sx')).toEqual({ ok: false, error: 'already-in-room' });
    b.create('c2', 'Bo', 'Q2W3E', 's2');
    expect(b.join('c2', 'Bo', 'K7MQP', 'sx')).toEqual({ ok: false, error: 'already-in-room' });
    expect(b.leave('c1')).toBe('K7MQP');
    expect(b.roomOf('c1')).toBeNull();
    expect(b.leave('c1')).toBeNull(); // leaving twice is inert
    expect(b.snapshot('K7MQP')).toBeNull(); // empty room deleted with its host
    // The released seat can never be reclaimed.
    expect(b.reclaim('c3', 's1', 'K7MQP')).toEqual({ ok: false, error: 'bad-session' });
  });

  it('snapshots are copies — callers cannot mutate the book', () => {
    const b = new RoomBook();
    b.create('c1', 'Aino', 'K7MQP', 's1');
    const snap = b.snapshot('K7MQP')!;
    snap.players.push({ id: 'fake', name: 'Fake' });
    snap.players[0]!.name = 'Tampered';
    expect(b.snapshot('K7MQP')!.players).toHaveLength(1);
    expect(b.snapshot('K7MQP')!.players[0]!.name).toBe('Aino');
  });

  it('dropout keeps the seat (disconnected); reclaim returns it to life', () => {
    const b = new RoomBook();
    b.create('c1', 'Aino', 'K7MQP', 's1');
    b.join('c2', 'Bo', 'K7MQP', 's2');
    expect(b.markDisconnected('c1')).toBe('K7MQP');
    const gone = b.snapshot('K7MQP')!;
    expect(gone.players).toEqual([
      { id: 's1', name: 'Aino', connected: false },
      { id: 's2', name: 'Bo', connected: true },
    ]);
    expect(b.roomOf('c1')).toBeNull(); // the dead connection holds nothing
    expect(b.connections('K7MQP').map((c) => c.connId)).toEqual(['c2']);

    const r = b.reclaim('c3', 's1', 'K7MQP');
    expect(r).toEqual({ ok: true, code: 'K7MQP', evicted: [] });
    const back = b.snapshot('K7MQP')!;
    expect(back.players[0]).toEqual({ id: 's1', name: 'Aino', connected: true });
    expect(b.seatOf('c3')).toBe('s1'); // same match identity, new socket
  });

  it('spectator dropouts vanish — watchers are ephemeral', () => {
    const b = new RoomBook();
    b.create('c1', 'Host', 'K7MQP', 's1');
    b.joinSpectator('c2', 'Watcher', 'K7MQP');
    expect(b.markDisconnected('c2')).toBe('K7MQP');
    expect(b.snapshot('K7MQP')!.spectators).toEqual([]);
    expect(b.snapshot('K7MQP')!.players).toHaveLength(1);
  });

  it('reclaim refuses stale tokens, wrong rooms and strangers', () => {
    const b = new RoomBook();
    b.create('c1', 'Aino', 'K7MQP', 's1');
    b.markDisconnected('c1');
    expect(b.reclaim('c2', 'nope', 'K7MQP')).toEqual({ ok: false, error: 'bad-session' });
    b.create('c3', 'Bo', 'Q2W3E', 's3');
    expect(b.reclaim('c4', 's1', 'Q2W3E')).toEqual({ ok: false, error: 'bad-session' }); // wrong room
    expect(b.reclaim('c3', 's1', 'K7MQP')).toEqual({ ok: false, error: 'already-in-room' });
  });

  it('a double join with one token evicts the older connection', () => {
    const b = new RoomBook();
    b.create('c1', 'Aino', 'K7MQP', 's1');
    const r = b.reclaim('c2', 's1', 'K7MQP');
    expect(r).toEqual({ ok: true, code: 'K7MQP', evicted: ['c1'] });
    expect(b.connections('K7MQP')).toEqual([{ connId: 'c2', youId: 's1', session: 's1' }]);
  });

  it('player cap counts live jumpers — absent seats do not block the room', () => {
    const b = new RoomBook();
    b.create('c1', 'P1', 'K7MQP', 's1');
    for (let i = 2; i <= MAX_PLAYERS; i++) b.join(`c${i}`, `P${i}`, 'K7MQP', `s${i}`);
    expect(b.join('c9', 'Over', 'K7MQP', 's9').ok).toBe(true); // full → spectator
    b.markDisconnected('c5'); // P5 goes quiet: their seat waits, the slot frees
    expect(b.join('c10', 'P9', 'K7MQP', 's10').ok).toBe(true);
    const players = b.snapshot('K7MQP')!.players;
    expect(players.filter((p) => p.connected !== false)).toHaveLength(MAX_PLAYERS);
    // Reclaiming after cap pressure is always allowed — it is their seat.
    expect(b.reclaim('c20', 's5', 'K7MQP').ok).toBe(true);
  });

  it('a room survives with only disconnected seats, and dies with its last leave', () => {
    const b = new RoomBook();
    b.create('c1', 'Aino', 'K7MQP', 's1');
    b.markDisconnected('c1');
    expect(b.snapshot('K7MQP')).not.toBeNull(); // the board waits for them
    expect(b.leave('ghost')).toBeNull();
    // The seat is alive again for reclaim, and explicit leave ends it:
    b.reclaim('c2', 's1', 'K7MQP');
    expect(b.leave('c2')).toBe('K7MQP');
    expect(b.snapshot('K7MQP')).toBeNull();
    expect(b.reclaim('c3', 's1', 'K7MQP')).toEqual({ ok: false, error: 'bad-session' });
  });
});

describe('looks and abilities (Phase 13)', () => {
  it('keeps a look with its seat and equal terms unless the host says otherwise', () => {
    const book = new RoomBook();
    book.create('c1', 'A', 'ABCDE', 's1');
    book.create('c2', 'B', 'FGHJK', 's2', true);
    expect(book.snapshot('ABCDE')!.traits).toBe(false);
    expect(book.snapshot('FGHJK')!.traits).toBe(true);
    const jumper = { nation: 'CZE', look: { suit: 1 } };
    expect(book.setJumper('c1', jumper)).toBe('ABCDE');
    book.markDisconnected('c1');
    expect(book.snapshot('ABCDE')!.players[0]!.jumper).toEqual(jumper);
    book.joinSpectator('c3', 'W', 'ABCDE');
    expect(book.setJumper('c3', jumper)).toBeNull(); // nobody watches in costume
    expect(book.setJumper('nobody', jumper)).toBeNull();
  });
});
