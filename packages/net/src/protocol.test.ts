import { describe, expect, it } from 'vitest';
import { isRoomCode, parseClientMessage, parseServerMessage, sanitizeName } from './protocol.ts';

describe('mp protocol v1 (esj-mp-v1)', () => {
  it('client messages parse only in exact shape', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'create', name: 'Aino' }))).toEqual({
      t: 'create',
      name: 'Aino',
    });
    expect(parseClientMessage(JSON.stringify({ t: 'join', code: 'ABC23', name: 'Bo' }))).toEqual({
      t: 'join',
      code: 'ABC23',
      name: 'Bo',
    });
    expect(parseClientMessage('{"t":"leave"}')).toEqual({ t: 'leave' });
    // Rejections: junk, missing fields, wrong types, unknown kinds.
    expect(parseClientMessage('not json')).toBeNull();
    expect(parseClientMessage('"a string"')).toBeNull();
    expect(parseClientMessage('null')).toBeNull();
    expect(parseClientMessage('{"t":"create"}')).toBeNull();
    expect(parseClientMessage('{"t":"create","name":7}')).toBeNull();
    expect(parseClientMessage('{"t":"join","code":"short","name":"x"}')).toBeNull();
    expect(parseClientMessage('{"t":"teleport","x":1}')).toBeNull();
  });

  it('join codes normalize to uppercase and must pass the alphabet', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'join', code: 'ab3de', name: 'x' }))).toEqual({
      t: 'join',
      code: 'AB3DE',
      name: 'x',
    });
    expect(isRoomCode('AB0DE')).toBe(false); // no confusable 0
    expect(isRoomCode('ABI23')).toBe(false); // no confusable I
    expect(isRoomCode('K7MQP')).toBe(true);
  });

  it('server room frames validate the full roster, errors validate codes', () => {
    const room = {
      t: 'room',
      code: 'K7MQP',
      youId: 'c1',
      players: [{ id: 'c1', name: 'Aino' }],
      spectators: [],
    };
    expect(parseServerMessage(JSON.stringify(room))).toEqual(room);
    expect(parseServerMessage(JSON.stringify({ ...room, players: [{ id: 'c1' }] }))).toBeNull(); // roster entries must be complete
    expect(parseServerMessage('{"t":"error","code":"unknown-room","message":"gone"}')).toEqual({
      t: 'error',
      code: 'unknown-room',
      message: 'gone',
    });
    expect(parseServerMessage('{"t":"error","code":"hack-the-planet"}')).toBeNull();
  });

  it('names are sanitized: control chars stripped, capped, never empty', () => {
    expect(sanitizeName('  Matti\u0000\u001b ')).toBe('Matti');
    expect(sanitizeName('x'.repeat(40))).toHaveLength(24);
    expect(sanitizeName('   ')).toBe('Pilot');
    expect(sanitizeName(undefined)).toBe('Pilot');
    expect(sanitizeName('J', 'Fallback')).toBe('J');
  });
});
