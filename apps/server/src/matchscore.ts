/**
 * Submission scoring (ADR-0014: M30 honest recompute + M31 authoritative
 * re-sim). The server never trusts a reported points figure: a submission
 * carries the canonical `esj-replay-v1` document (decoded through the battle-
 * tested strict decoder) plus the exact observables the client scored with.
 *
 * M31 gate order, cheapest and most decisive first:
 *  1. the claim must describe exactly the attached replay (M30 checks);
 *  2. the physics anchor: header config hash must reproduce standard
 *     physics (sandbox tags and unknown profiles die here);
 *  3. the re-sim: the recorded command stream must reproduce the recorded
 *     trajectory within measured tolerance, and its landing verdict becomes
 *     the AUTHORITATIVE observables — a borderline call the client won by
 *     float luck still yields a fair, server-computed score;
 *  4. the FIS total is recomputed from the server's verdict + the replay's
 *     flight samples, wind and judge seed.
 */
import { getHill } from '@esj/hills';
import { computeJumpScore, type ScoredOutcome } from '@esj/scoring';
import { decodeReplay } from '@esj/replay';
import type { MpErrorCode, ScoreClaim, SubmitPhysics } from '@esj/net';
import type { ScoredCell } from './matches.ts';
import { resimValidate } from './resim.ts';

/** The scored cell carries `hillId` too: persistence files each verified jump
 *  under the hill it was actually jumped on (M34), and the match view strips
 *  the extra field before anything goes on the wire. */
export type ScoredSubmission =
  { ok: true; entry: ScoredCell } | { ok: false; error: MpErrorCode; detail?: string };

const OUTCOMES: string[] = ['telemark', 'landed', 'jump-out', 'fall', 'crash'];
/** The longest imaginable jump on our largest fictional hill, generously. */
const MAX_PLAUSIBLE_DISTANCE_M = 6000;

function bad(detail: string): ScoredSubmission {
  return { ok: false, error: 'bad-replay', detail };
}

/**
 * Full server-side submission gate. `physics.assist` is the client's
 * reconstruction hint — anchored (and thereby proven) by the config hash.
 */
export function verifySubmission(
  replayJson: string,
  score: ScoreClaim,
  physics: SubmitPhysics,
  /** The room lets jumpers keep their abilities. */
  traits = false,
): ScoredSubmission {
  let file;
  try {
    file = decodeReplay(replayJson);
  } catch {
    return bad('hostile or broken document');
  }
  let hill;
  try {
    hill = getHill(file.header.hillId);
  } catch {
    return { ok: false, error: 'unknown-hill', detail: `no hill ${file.header.hillId}` };
  }
  // The claim must describe exactly the jump the replay documents (M30).
  if (file.header.distanceM !== score.distanceM) return bad('claim distance ≠ header');
  if (file.header.outcome !== score.outcome) return bad('claim outcome ≠ header');
  if (
    file.header.telemarkQuality !== undefined &&
    file.header.telemarkQuality !== score.telemarkQuality
  )
    return bad('claim telemark quality ≠ header');
  if (!OUTCOMES.includes(score.outcome)) return bad('unknown outcome');
  if (score.distanceM < 0 || score.distanceM > MAX_PLAUSIBLE_DISTANCE_M)
    return bad('implausible distance');
  if (score.flight.length === 0 || score.flight.length > 500_000) return bad('flight samples');
  if (Math.abs(score.avgWindMs) > 60) return bad('implausible wind');

  if (!traits && physics.abilities?.some((v) => v !== 0))
    return {
      ok: false,
      error: 'bad-config',
      detail: 'this room is flown with equal abilities',
    };

  // M31: re-sim under the anchor; its landing verdict is authoritative.
  const res = resimValidate(file, score, physics);
  if (!res.ok) return { ok: false, error: res.error, detail: res.detail };
  if (!OUTCOMES.includes(res.measured.outcome)) return bad('re-sim verdict not a real outcome');

  const js = computeJumpScore(
    { kM: hill.kM, hsM: hill.hsM, windFactorHeadMs: hill.scoring?.windFactorHeadMs },
    {
      distanceM: res.measured.distanceM,
      outcome: res.measured.outcome as ScoredOutcome,
      telemarkQuality: res.measured.telemarkQuality,
      flight: score.flight,
      avgWindMs: res.measured.avgWindMs,
      seed: score.seed,
    },
  );
  return {
    ok: true,
    entry: {
      distanceM: js.distanceM,
      points: js.totalPoints,
      outcome: res.measured.outcome,
      hillId: file.header.hillId,
    },
  };
}
