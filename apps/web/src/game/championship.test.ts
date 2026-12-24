import { describe, expect, it } from 'vitest';
import { getHill } from '@esj/hills';
import {
  bookChampEvent,
  champEvents,
  champOver,
  decodeChamp,
  encodeChamp,
  finalOrder,
  FLYING_HILLS,
  medalTable,
  startChamp,
  startChampEvent,
  type ChampId,
  type ChampState,
} from './championship.ts';
import {
  advanceStage,
  closeStage,
  fieldCount,
  humanIdx,
  NOBODY,
  recordHumanJump,
  type TourState,
} from './tournament.ts';

const champ = (id: ChampId): ChampState =>
  startChamp({
    id,
    seed: 9,
    hillId: 'planica-240',
    women: false,
    pick: null,
    nation: 'CZE',
    role: 'one',
    difficulty: 'club',
  });

function play(t: TourState, points: number): TourState {
  for (let i = 0; i < 20 && t.phase === 'playing'; i++) {
    if (humanIdx(t) === NOBODY) closeStage(t);
    else recordHumanJump(t, { distanceM: 130, points, outcome: 'telemark' });
    advanceStage(t);
  }
  return t;
}

describe('championships', () => {
  it('fly on flying hills, and the Games have a normal and a large one', () => {
    for (const h of FLYING_HILLS) expect(getHill(h).category).toBe('flying');
    const hills = champEvents(champ('games')).map((e) => getHill(e.hillId).category);
    expect(new Set(hills)).toEqual(new Set(['normal', 'large']));
  });

  it('the flying title is decided in four rounds: forty start, thirty go on', () => {
    const s = champ('flying');
    const t = startChampEvent(s, 'sport', false);
    expect(t.format.stageHills).toHaveLength(4);
    expect(fieldCount(t)).toBe(40);
    recordHumanJump(t, { distanceM: 230, points: 500, outcome: 'telemark' });
    advanceStage(t);
    expect(fieldCount(t)).toBe(30);
    play(t, 500);
    expect(t.stageIdx).toBe(3);
    const order = finalOrder(t);
    expect(order[0]).toMatchObject({ key: 'you', isMe: true, total: 2000 });
    expect(order).toHaveLength(40);
    // Those cut after the first round stay behind everybody who flew on.
    expect(Math.max(...order.slice(30).map((p) => p.total))).toBeLessThan(400);
  });

  it('counts medals by nation and ends after its last event', () => {
    const s = champ('games');
    const points = [900, -300, -300, -300];
    for (const p of points) {
      const t = play(startChampEvent(s, 'sport', false), p);
      expect(bookChampEvent(s, t, 'CZE')).toBe(true);
    }
    expect(champOver(s)).toBe(true);
    expect(s.results.map((r) => r.place === 1)).toEqual([true, false, false, false]);
    const table = medalTable(s);
    expect(table.flatMap((m) => m.medals).reduce((a, b) => a + b, 0)).toBe(12);
    expect(table.find((m) => m.nation === 'CZE')!.medals[0]).toBe(1);
    expect(decodeChamp(encodeChamp(s))).toEqual(s);
  });

  it('refuses what could not have been stored', () => {
    const s = champ('flying');
    expect(decodeChamp(encodeChamp(s))).toEqual(s);
    for (const bad of [
      { id: 'summer' },
      { hillId: 'liberec-136' },
      { nation: 'XXX' },
      { pick: 'nobody' },
      { role: 'some' },
      { results: [{ podium: [], place: 1 }] },
    ])
      expect(decodeChamp(JSON.stringify({ ...s, ...bad }))).toBeNull();
    expect(decodeChamp('{')).toBeNull();
    expect(decodeChamp(null)).toBeNull();
  });
});
