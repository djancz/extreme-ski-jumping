import { describe, expect, it } from 'vitest';
import { HILL_CATALOG } from '@esj/hills';
import {
  challengeFor,
  extremeLadder,
  isExtremeLadderHill,
  isRoomHill,
  judgeChallenge,
  mileReached,
} from './extreme.ts';

describe('extreme mode (M27)', () => {
  it('the ladder holds exactly the flying + extreme hills, smallest first', () => {
    const all = Object.values(HILL_CATALOG);
    const ladder = extremeLadder(all);
    expect(ladder.every((h) => isExtremeLadderHill(h))).toBe(true);
    expect(ladder.map((h) => h.id)).toEqual([
      'harrachov-210',
      'klopfer-235',
      'kulm-235',
      'planica-240',
      'vikersund-240',
      'kilometer-1000',
      'montblanc-2000',
      'k2-3200',
      'abyss-5000',
      'everest-8849',
    ]);
    // The ordinary hills (and the training hill) are not on the ladder.
    expect(isExtremeLadderHill(HILL_CATALOG['proto-100']!)).toBe(false);
    expect(isExtremeLadderHill(HILL_CATALOG['oslo-134']!)).toBe(false);
  });

  it('the challenge bar is a real physics jump by a named legend rival', () => {
    const ch = challengeFor(HILL_CATALOG['vikersund-240']!, 'realistic');
    expect(ch.rivalName.length).toBeGreaterThan(0);
    expect(ch.targetM).toBeGreaterThan(0);
    expect(ch.label).toContain(ch.rivalName);
    expect(ch.label).toContain(ch.targetM.toFixed(1));
    // Deterministic: same hill+profile → same bar (it is seeded physics, not a whim).
    expect(challengeFor(HILL_CATALOG['vikersund-240']!, 'realistic')).toEqual(ch);
  });

  it('judging needs both distance and telemark — partials never pass', () => {
    const ch = { rivalName: 'Rival', targetM: 200, label: '' };
    expect(judgeChallenge(ch, { distanceM: 205, outcome: 'telemark' }).pass).toBe(true);
    expect(judgeChallenge(ch, { distanceM: 205, outcome: 'landed' }).pass).toBe(false);
    expect(judgeChallenge(ch, { distanceM: 205, outcome: 'landed' }).label).toContain('telemark');
    expect(judgeChallenge(ch, { distanceM: 200, outcome: 'telemark' }).pass).toBe(false); // not strictly past
    expect(judgeChallenge(ch, { distanceM: 150, outcome: 'crash' }).label).toContain('Down');
    expect(judgeChallenge(ch, { distanceM: 190, outcome: 'landed' }).label).toContain(
      '10.0 m short',
    );
  });
});

describe('giant hills (Phase 8)', () => {
  it('stay out of multiplayer rooms, everything else can be flown there', () => {
    const barred = Object.values(HILL_CATALOG).filter((h) => !isRoomHill(h));
    expect(barred.map((h) => h.id)).toEqual([
      'kilometer-1000',
      'montblanc-2000',
      'k2-3200',
      'abyss-5000',
      'everest-8849',
    ]);
  });

  it('celebrate their billboards for a moment', () => {
    expect(mileReached(999, 5000)).toBeNull();
    expect(mileReached(1010, 5000)).toBe('1 km!');
    expect(mileReached(1200, 5000)).toBeNull();
    expect(mileReached(3001, 5000)).toBe('3 km!');
    expect(mileReached(260, 1000)).toBe('250 m!');
    expect(mileReached(30, 1000)).toBeNull();
  });

  it('The Kilometer has a bar set by a rival who really flew it', () => {
    const ch = challengeFor(HILL_CATALOG['kilometer-1000']!, 'sport');
    expect(ch.targetM).toBeGreaterThan(800);
  });
});
