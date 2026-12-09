import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS, MAX_SPECTATORS, RoomBook } from './rooms.ts';

const names = (book: RoomBook, code: string) => ({
  players: book.snapshot(code)?.players.map((p) => p.name) ?? [],
  spectators: book.snapshot(code)?.spectators.map((p) => p.name) ?? [],
});

describe('room book (esj-mp-v1 lobby)', () => {
  it('create registers the host and a snapshot reflects it', () => {
    const b = new RoomBook();
    expect(b.create('c1', 'Aino', 'K7MQP')).toEqual({ ok: true, code: 'K7MQP' });
    expect(names(b, 'K7MQP')).toEqual({ players: ['Aino'], spectators: [] });
    expect(b.roomOf('c1')).toBe('K7MQP');
    expect(b.members('K7MQP').map((p) => p.id)).toEqual(['c1']);
  });

  it('codes are case-normalized; unknown rooms and bad codes fail cleanly', () => {
    const b = new RoomBook();
    b.create('c1', 'Aino', 'K7MQP');
    expect(b.join('c2', 'Bo', 'k7mqp')).toEqual({ ok: true, code: 'K7MQP' });
    expect(b.join('c3', 'Eve', 'ZZZZZ')).toEqual({ ok: false, error: 'unknown-room' });
    expect(b.create('c4', 'Dee', 'AB0DE')).toEqual({ ok: false, error: 'room-full' }); // bad format
  });

  it('join keeps join order, full player slots overflow to spectators', () => {
    const b = new RoomBook();
    b.create('c1', 'P1', 'K7MQP');
    for (let i = 2; i <= MAX_PLAYERS; i++) b.join(`c${i}`, `P${i}`, 'K7MQP');
    expect(b.join('c9', 'Late', 'K7MQP')).toEqual({ ok: true, code: 'K7MQP' });
    const s = names(b, 'K7MQP');
    expect(s.players).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']);
    expect(s.spectators).toEqual(['Late']);
  });

  it('spectator joins never take player slots, and both rosters cap', () => {
    const b = new RoomBook();
    b.create('c1', 'Host', 'K7MQP');
    expect(b.joinSpectator('c2', 'Watcher', 'K7MQP')).toEqual({ ok: true, code: 'K7MQP' });
    expect(names(b, 'K7MQP')).toEqual({ players: ['Host'], spectators: ['Watcher'] });
    for (let i = 3; i < 3 + MAX_SPECTATORS; i++) b.joinSpectator(`c${i}`, `W${i}`, 'K7MQP');
    expect(b.joinSpectator('c99', 'Crowded', 'K7MQP')).toEqual({ ok: false, error: 'room-full' });
  });

  it('one connection, one room: double entry is rejected, leave cleans up', () => {
    const b = new RoomBook();
    b.create('c1', 'Aino', 'K7MQP');
    expect(b.join('c1', 'Aino', 'K7MQP')).toEqual({ ok: false, error: 'already-in-room' });
    b.create('c2', 'Bo', 'Q2W3E');
    expect(b.join('c2', 'Bo', 'K7MQP')).toEqual({ ok: false, error: 'already-in-room' });
    expect(b.leave('c1')).toBe('K7MQP');
    expect(b.roomOf('c1')).toBeNull();
    expect(b.leave('c1')).toBeNull(); // leaving twice is inert
    expect(b.snapshot('K7MQP')).toBeNull(); // empty room deleted with its host
  });

  it('snapshots are copies — callers cannot mutate the book', () => {
    const b = new RoomBook();
    b.create('c1', 'Aino', 'K7MQP');
    const snap = b.snapshot('K7MQP')!;
    snap.players.push({ id: 'fake', name: 'Fake' });
    expect(b.snapshot('K7MQP')!.players).toHaveLength(1);
  });
});
