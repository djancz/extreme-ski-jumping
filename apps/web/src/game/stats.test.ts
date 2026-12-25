import { describe, expect, it } from 'vitest';
import { SCORING_RULES } from '@esj/scoring';
import type { JumpRecordEntry } from './records.ts';
import { buildStatsView, hillMedals, recordTags, recentJumps, summarizeStats } from './stats.ts';

const e = (o: Partial<JumpRecordEntry>): JumpRecordEntry => ({
  hillId: 'proto-100',
  profileId: 'realistic',
  distanceM: 90,
  points: 120,
  outcome: 'telemark',
  tsMs: 0,
  rules: SCORING_RULES,
  ...o,
});

const HILLS = [
  { id: 'proto-100', name: 'Local Training Hill HS100' },
  { id: 'willingen-147', name: 'Willingen HS147' },
];

describe('record book (M21)', () => {
  it('shows the best of the older rules beside the medals, never among them', () => {
    const old = e({ points: 300, distanceM: 101, profileId: 'sport', rules: undefined });
    const now = e({ points: 140, distanceM: 96, profileId: 'sport' });
    const [row] = hillMedals([old, now], HILLS);
    expect(row!.bests).toEqual([now]);
    expect(row!.older).toBe(old);
    const s = summarizeStats([old, now]);
    expect(s.bestRankedPoints).toBe(140);
    expect(s.longestRankedM).toBe(101); // metres are metres
    expect(recordTags(old)).toEqual(['older points']);
  });

  it('summary counts outcomes and splits clean vs assisted honestly', () => {
    const entries = [
      e({ outcome: 'telemark', distanceM: 95, points: 130 }),
      e({ outcome: 'landed', distanceM: 92, points: 118 }),
      e({ outcome: 'jump-out', distanceM: 88, points: 100 }),
      e({ outcome: 'fall', distanceM: 60, points: 40 }),
      e({ outcome: 'crash', distanceM: 30, points: 10 }),
      e({ outcome: 'telemark', distanceM: 99, points: 140, assist: 'beginner' }), // dimmed monster
      e({ outcome: 'telemark', distanceM: 105, points: 160, profileId: 'arcade' }), // arcade monster
    ];
    const s = summarizeStats(entries);
    expect(s.jumps).toBe(7);
    expect(s.cleanJumps).toBe(6);
    expect(s.assistedJumps).toBe(1);
    expect(s.telemarks).toBe(3);
    expect(s.landings).toBe(1);
    expect(s.jumpOuts).toBe(1);
    expect(s.falls).toBe(2);
    expect(s.totalDistanceM).toBeCloseTo(95 + 92 + 88 + 60 + 30 + 99 + 105);
    // neither monster (assisted, arcade) becomes a headline stat (ADR-0007)
    expect(s.longestRankedM).toBe(95);
    expect(s.bestRankedPoints).toBe(130);
    expect(s.hillsVisited).toBe(1);
  });

  it('medals are per hill AND per profile — an arcade jump never medals on the realistic board', () => {
    const entries = [
      e({ distanceM: 90, points: 120 }),
      e({ distanceM: 97, points: 150, profileId: 'arcade' }),
      e({ hillId: 'willingen-147', distanceM: 130, points: 125 }),
    ];
    const rows = hillMedals(entries, HILLS);
    expect(rows.map((r) => r.hillId)).toEqual(['proto-100', 'willingen-147']); // catalog order, visited only
    expect(rows[0]!.bests.map((b) => b.profileId)).toEqual(['realistic', 'arcade']);
    expect(rows[0]!.bests[1]!.distanceM).toBe(97);
    expect(rows[1]!.bests.length).toBe(1);
  });

  it('assisted bests stay visible but dimmed — never in the medal list', () => {
    const rows = hillMedals([e({ points: 200, assist: 'standard' })], HILLS);
    expect(rows[0]!.bests.length).toBe(0);
    expect(rows[0]!.historyBest!.points).toBe(200);
  });

  it('M27 quarantine: extreme/sandbox jumps never medal, headline or tag quietly', () => {
    const entries = [
      e({ distanceM: 90, points: 120 }),
      e({ distanceM: 300, points: 500, mode: 'extreme' }), // The Abyss stays out
      e({ distanceM: 900, points: 900, mode: 'sandbox' }), // moon gravity never medaled here
    ];
    const s = summarizeStats(entries);
    expect(s.quarantinedJumps).toBe(2);
    expect(s.cleanJumps).toBe(1);
    expect(s.longestRankedM).toBe(90); // quarantined monsters never headline
    const rows = hillMedals(entries, HILLS);
    expect(rows[0]!.bests.length).toBe(1);
    expect(rows[0]!.historyBest!.points).toBe(900);
    expect(recordTags(entries[1]!)).toEqual(['realistic', 'extreme']);
    expect(recordTags(entries[2]!)).toEqual(['realistic', 'sandbox']);
    expect(recordTags(e({ profileId: 'sport', mode: 'quick' }))).toEqual([]); // ordinary modes stay quiet
    expect(recordTags(e({ profileId: 'sport', mode: 'meet', assist: 'standard' }))).toEqual([
      'assist standard',
    ]);
  });

  it('recent jumps come newest first, capped', () => {
    const entries = [e({ tsMs: 10 }), e({ tsMs: 30 }), e({ tsMs: 20 })];
    expect(recentJumps(entries, 2).map((r) => r.tsMs)).toEqual([30, 20]);
    expect(recentJumps([], 5)).toEqual([]);
  });

  it('headline and medals take both ranked profiles, each on its own board (Phase 8)', () => {
    const entries = [
      e({ profileId: 'sport', distanceM: 97, points: 131 }),
      e({ profileId: 'realistic', distanceM: 94, points: 128 }),
      e({ profileId: 'arcade', distanceM: 110, points: 170 }),
    ];
    expect(summarizeStats(entries).longestRankedM).toBe(97);
    const row = hillMedals(entries, HILLS)[0]!;
    expect(row.bests.map((b) => b.profileId)).toEqual(['sport', 'realistic', 'arcade']);
  });

  it('tags stay quiet for clean Sport jumps, honest otherwise', () => {
    expect(recordTags(e({ profileId: 'sport' }))).toEqual([]);
    expect(recordTags(e({ profileId: 'realistic' }))).toEqual(['realistic']);
    expect(recordTags(e({ profileId: 'arcade' }))).toEqual(['arcade']);
    expect(recordTags(e({ profileId: 'sport', assist: 'beginner' }))).toEqual(['assist beginner']);
    expect(recordTags(e({ profileId: 'extreme', assist: 'standard' }))).toEqual([
      'extreme',
      'assist standard',
    ]);
  });

  it('buildStatsView resolves hill names for the recent list', () => {
    const view = buildStatsView([e({ tsMs: 5, hillId: 'willingen-147' })], HILLS);
    expect(view.summary.jumps).toBe(1);
    expect(view.recent[0]!.hillName).toBe('Willingen HS147');
    expect(view.recent[0]!.entry.hillId).toBe('willingen-147');
  });
});
