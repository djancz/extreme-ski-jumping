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
    expect(parseClientMessage('{"t":"join","code":7,"name":"x"}')).toBeNull();
    expect(parseClientMessage('{"t":"teleport","x":1}')).toBeNull();
  });

  it('join codes normalize; a mistyped alphabet is the server domain, not the protocol', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'join', code: ' ab3de ', name: 'x' }))).toEqual({
      t: 'join',
      code: 'AB3DE',
      name: 'x',
    });
    // A typo landing on the confusable-char exclusion must reach room logic so
    // the player hears "no room", not "protocol error".
    expect(parseClientMessage(JSON.stringify({ t: 'join', code: 'ABI23', name: 'x' }))).toEqual({
      t: 'join',
      code: 'ABI23',
      name: 'x',
    });
    expect(
      parseClientMessage(JSON.stringify({ t: 'join', code: 'X'.repeat(25), name: 'x' })),
    ).toBeNull();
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

  it('welcome frames carry an optional process boot id', () => {
    expect(parseServerMessage('{"t":"welcome","id":"c1","boot":"b7"}')).toEqual({
      t: 'welcome',
      id: 'c1',
      boot: 'b7',
    });
    // A server without the field must stay parseable — additive, not breaking.
    expect(parseServerMessage('{"t":"welcome","id":"c1"}')).toEqual({ t: 'welcome', id: 'c1' });
    expect(parseServerMessage('{"t":"welcome","id":"c1","boot":7}')).toBeNull();
    expect(parseServerMessage(`{"t":"welcome","id":"c1","boot":"${'b'.repeat(65)}"}`)).toBeNull();
  });

  it('names are sanitized: control chars stripped, capped, never empty', () => {
    expect(sanitizeName('  Matti\u0000\u001b ')).toBe('Matti');
    expect(sanitizeName('x'.repeat(40))).toHaveLength(24);
    expect(sanitizeName('   ')).toBe('Pilot');
    expect(sanitizeName(undefined)).toBe('Pilot');
    expect(sanitizeName('J', 'Fallback')).toBe('J');
  });

  it('carries looks as flat data and refuses anything else (Phase 13)', () => {
    const jumper = { nation: 'CZE', look: { suit: 0x112233, pattern: 'yoke' } };
    const create = { t: 'create', name: 'A', traits: true, jumper };
    expect(parseClientMessage(JSON.stringify(create))).toEqual(create);
    expect(parseClientMessage('{"t":"create","name":"A","traits":"yes"}')).toEqual({
      t: 'create',
      name: 'A',
    });
    const join = { t: 'join', code: 'ABCDE', name: 'B', jumper };
    expect(parseClientMessage(JSON.stringify(join))).toEqual(join);
    expect(parseClientMessage(JSON.stringify({ t: 'jumper', jumper }))).toEqual({
      t: 'jumper',
      jumper,
    });
    for (const bad of [
      null,
      { nation: 'cze', look: {} },
      { nation: 'CZE', look: [] },
      { nation: 'CZE', look: { a: { b: 1 } } },
      { nation: 'CZE', look: { 'a b': 1 } },
      { nation: 'CZE', look: { a: 'x'.repeat(30) } },
      {
        nation: 'CZE',
        look: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, i])),
      },
    ])
      expect(parseClientMessage(JSON.stringify({ t: 'jumper', jumper: bad }))).toBeNull();
    const room = (players: unknown[]): string =>
      JSON.stringify({
        t: 'room',
        code: 'ABCDE',
        youId: 'a',
        traits: true,
        players,
        spectators: [],
      });
    const got = parseServerMessage(
      room([
        { id: 'a', name: 'A', jumper },
        { id: 'b', name: 'B' },
      ]),
    );
    expect(got).toMatchObject({ traits: true, players: [{ id: 'a', jumper }, { id: 'b' }] });
    // A look from a newer client costs nobody the room.
    expect(parseServerMessage(room([{ id: 'a', name: 'A', jumper: 7 }]))).toMatchObject({
      players: [{ id: 'a', name: 'A' }],
    });
  });

  it('M30: match frames parse only in exact shape', () => {
    expect(parseClientMessage('{"t":"ready"}')).toEqual({ t: 'ready' });
    expect(parseClientMessage('{"t":"rematch"}')).toEqual({ t: 'rematch' });
    expect(parseClientMessage('{"t":"create","name":"A","rounds":2}')).toEqual({
      t: 'create',
      name: 'A',
      rounds: 2,
    });
    expect(parseClientMessage('{"t":"create","name":"A","rounds":9}')).toBeNull();
    expect(parseClientMessage('{"t":"create","name":"A","rounds":"2"}')).toBeNull();
    const submit = {
      t: 'submit',
      replay: '{"header":{}}',
      score: {
        distanceM: 105.3,
        outcome: 'telemark',
        telemarkQuality: 0.8,
        flight: [{ alphaDeg: 25, wobble: 0.1, vOpen: 0.5 }],
        avgWindMs: 1.1,
        seed: 42,
      },
      physics: { assist: 'off' },
    };
    expect(parseClientMessage(JSON.stringify(submit))).toEqual(submit);
    const able = { ...submit, physics: { assist: 'off', abilities: [1, 0, 0, -1] } };
    expect(parseClientMessage(JSON.stringify(able))).toEqual(able);
    for (const abilities of [[1, 2], 'x', [1, 0, 0, '1']])
      expect(
        parseClientMessage(JSON.stringify({ ...submit, physics: { assist: 'off', abilities } })),
      ).toBeNull();
    // M31: the physics declaration is part of the submit frame.
    expect(parseClientMessage(JSON.stringify({ ...submit, physics: undefined }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ ...submit, physics: {} }))).toBeNull();
    expect(
      parseClientMessage(
        JSON.stringify({ ...submit, score: { ...submit.score, distanceM: 'NaN' } }),
      ),
    ).toBeNull();
    expect(
      parseClientMessage(
        JSON.stringify({ ...submit, score: { ...submit.score, flight: [{ alphaDeg: 1 }] } }),
      ),
    ).toBeNull();
    // NaN smuggled through JSON (null literal) must die in the finite check.
    expect(
      parseClientMessage(JSON.stringify({ ...submit, score: { ...submit.score, seed: null } })),
    ).toBeNull();
  });

  it('M30: match views validate down to every standings cell', () => {
    const match = {
      phase: 'round',
      round: 1,
      rounds: 3,
      turnId: 'c1',
      ready: ['c1'],
      rows: [
        {
          playerId: 'c1',
          name: 'Aino',
          entries: [{ distanceM: 100.5, points: 55.5, outcome: 'telemark' }, null],
          total: 55.5,
        },
      ],
    };
    expect(parseServerMessage(JSON.stringify({ t: 'match', code: 'K7MQP', match }))).toEqual({
      t: 'match',
      code: 'K7MQP',
      match,
    });
    expect(
      parseServerMessage(
        JSON.stringify({ t: 'match', code: 'K7MQP', match: { ...match, phase: 'somewhere' } }),
      ),
    ).toBeNull();
    expect(
      parseServerMessage(
        JSON.stringify({
          t: 'match',
          code: 'K7MQP',
          match: { ...match, rows: [{ ...match.rows[0], total: 'lots' }] },
        }),
      ),
    ).toBeNull();
  });

  it('M34: records frames validate strictly in both directions', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'records', hill: 'proto-100' }))).toEqual({
      t: 'records',
      hill: 'proto-100',
    });
    expect(parseClientMessage(JSON.stringify({ t: 'records', hill: 3 }))).toBeNull();
    const answer = {
      t: 'records',
      hill: 'proto-100',
      top: [
        {
          pilot: 'Ada',
          distanceM: 104.5,
          points: 133.2,
          outcome: 'telemark',
          finishedAt: '2026-12-10T12:00:00.000Z',
        },
      ],
      recent: [
        {
          code: 'ABC23',
          rounds: 2,
          finishedAt: '2026-12-10T12:00:00.000Z',
          standings: [{ name: 'Ada', total: 250.5 }],
        },
      ],
    };
    expect(parseServerMessage(JSON.stringify(answer))).toEqual(answer);
    // Magnitudes, types and lengths are all bounded.
    expect(
      parseServerMessage(JSON.stringify({ ...answer, top: [{ ...answer.top[0], points: 9_999 }] })),
    ).toBeNull();
    expect(
      parseServerMessage(JSON.stringify({ ...answer, top: [{ ...answer.top[0], pilot: 7 }] })),
    ).toBeNull();
    expect(
      parseServerMessage(
        JSON.stringify({ ...answer, recent: [{ ...answer.recent[0], standings: [] }] }),
      ),
    ).not.toBeNull(); // an empty standings list is merely empty, not corrupt
    expect(parseServerMessage(JSON.stringify({ ...answer, recent: [{}] }))).toBeNull();
  });

  it('M33: pose frames validate strictly in both directions', () => {
    const s = [1, 2, 0, 0, 25, 100, 0.1, -0.2, 0.6, 0.1, 0, 3.2, 1, 0];
    const pose = { t: 'pose', hillId: 'proto-100', phase: 'flight', s };
    expect(parseClientMessage(JSON.stringify(pose))).toEqual(pose);
    // Field count, finite values, sane magnitude, known phases only.
    expect(parseClientMessage(JSON.stringify({ ...pose, s: s.slice(1) }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ ...pose, s: [...s.slice(0, 13), NaN] }))).toBeNull();
    expect(
      parseClientMessage(
        JSON.stringify({ ...pose, s: [...s.slice(0, 13), 9_999] }), // beyond any hill
      ),
    ).toBeNull();
    expect(parseClientMessage(JSON.stringify({ ...pose, phase: 'orbiting' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ ...pose, hillId: 7 }))).toBeNull();
    const relayed = { ...pose, code: 'K7MQP', from: 'seat-1' };
    expect(parseServerMessage(JSON.stringify(relayed))).toEqual(relayed);
    expect(parseServerMessage(JSON.stringify({ ...relayed, from: 42 }))).toBeNull();
  });

  it('M32: session tokens and connection flags ride join and room frames', () => {
    expect(
      parseClientMessage(
        JSON.stringify({ t: 'join', code: 'K7MQP', name: 'Aino', session: 'seat-9' }),
      ),
    ).toEqual({ t: 'join', code: 'K7MQP', name: 'Aino', session: 'seat-9' });
    expect(parseClientMessage('{"t":"join","code":"K7MQP","name":"A","session":7}')).toBeNull();
    expect(
      parseClientMessage(
        JSON.stringify({ t: 'join', code: 'K7MQP', name: 'A', session: 'x'.repeat(65) }),
      ),
    ).toBeNull();
    const room = {
      t: 'room',
      code: 'K7MQP',
      youId: 'seat-9',
      session: 'seat-9',
      players: [
        { id: 'seat-9', name: 'Aino', connected: false },
        { id: 'seat-2', name: 'Bo' },
      ],
      spectators: [],
    };
    expect(parseServerMessage(JSON.stringify(room))).toEqual(room);
    expect(parseServerMessage(JSON.stringify({ ...room, session: 7 }))).toBeNull();
    expect(
      parseServerMessage(
        JSON.stringify({ ...room, players: [{ id: 'x', name: 'y', connected: 'yes' }] }),
      ),
    ).toBeNull();
    expect(parseServerMessage('{"t":"error","code":"bad-session"}')).not.toBeNull();
    expect(parseServerMessage('{"t":"error","code":"seat-taken"}')).not.toBeNull();
  });

  it('M32: match rows carry the connection flag honestly', () => {
    const match = {
      phase: 'round',
      round: 1,
      rounds: 2,
      turnId: 's1',
      ready: [],
      rows: [
        {
          playerId: 's1',
          name: 'A',
          entries: [{ distanceM: 100, points: 55, outcome: 'telemark' }],
          total: 55,
        },
        { playerId: 's2', name: 'B', entries: [null], total: 0, connected: false },
      ],
    };
    expect(parseServerMessage(JSON.stringify({ t: 'match', code: 'K7MQP', match }))).toEqual({
      t: 'match',
      code: 'K7MQP',
      match,
    });
    expect(
      parseServerMessage(
        JSON.stringify({
          t: 'match',
          code: 'K7MQP',
          match: { ...match, rows: [{ ...match.rows[1], connected: 'nope' }] },
        }),
      ),
    ).toBeNull();
  });
});
