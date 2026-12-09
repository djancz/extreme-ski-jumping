/**
 * Submission scoring (ADR-0014, M30). The server never trusts a reported
 * points figure: a submission carries the canonical `esj-replay-v1` document
 * (decoded through the battle-tested strict decoder) plus the exact
 * observables the client scored with, and the server recomputes the FIS
 * total itself with the same pure ruleset — identical numbers to the client
 * HUD, because `computeJumpScore` is deterministic.
 *
 * Honest scope note shown to players: this verifies the *score arithmetic*
 * and that the claim describes the attached replay. Whether the physics that
 * produced that replay were standard is M31's re-sim validation job.
 */
import { getHill } from '@esj/hills';
import { computeJumpScore, type ScoredOutcome } from '@esj/scoring';
import { decodeReplay } from '@esj/replay';
import type { MatchEntryCell, MpErrorCode, ScoreClaim } from '@esj/net';

export type ScoredSubmission =
  { ok: true; entry: MatchEntryCell } | { ok: false; error: MpErrorCode };

const OUTCOMES: string[] = ['telemark', 'landed', 'jump-out', 'fall', 'crash'];
/** The longest imaginable jump on our largest fictional hill, generously. */
const MAX_PLAUSIBLE_DISTANCE_M = 6000;

function bad(): ScoredSubmission {
  return { ok: false, error: 'bad-replay' };
}

export function scoreSubmission(replayJson: string, score: ScoreClaim): ScoredSubmission {
  let file;
  try {
    file = decodeReplay(replayJson);
  } catch {
    return bad(); // hostile or broken document: the strict decoder says no
  }
  let hill;
  try {
    hill = getHill(file.header.hillId);
  } catch {
    return { ok: false, error: 'unknown-hill' };
  }
  // The claim must describe exactly the jump the replay documents.
  if (file.header.distanceM !== score.distanceM) return bad();
  if (file.header.outcome !== score.outcome) return bad();
  if (
    file.header.telemarkQuality !== undefined &&
    file.header.telemarkQuality !== score.telemarkQuality
  )
    return bad();
  if (!OUTCOMES.includes(score.outcome)) return bad();
  if (score.distanceM < 0 || score.distanceM > MAX_PLAUSIBLE_DISTANCE_M) return bad();
  if (score.flight.length === 0 || score.flight.length > 500_000) return bad();
  if (Math.abs(score.avgWindMs) > 60) return bad();

  const js = computeJumpScore(
    { kM: hill.kM, hsM: hill.hsM, windFactorHeadMs: hill.scoring?.windFactorHeadMs },
    {
      distanceM: score.distanceM,
      outcome: score.outcome as ScoredOutcome,
      telemarkQuality: score.telemarkQuality,
      flight: score.flight,
      avgWindMs: score.avgWindMs,
      seed: score.seed,
    },
  );
  return {
    ok: true,
    entry: { distanceM: js.distanceM, points: js.totalPoints, outcome: score.outcome },
  };
}
