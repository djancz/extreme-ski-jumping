# Scoring — ruleset-fis-v1

Versioned competition ruleset in `@esj/scoring`. Deterministic: same jump events +
seed → same score (judge "opinions" come from the seeded shared RNG). Records are
only accepted under `realistic` + this ruleset (ADR-0007).

## Provenance key

- **[V]** verified — published FIS documents (ICR, jury result sheets, judging guidelines)
- **[~]** approximated — derived/interpolated, labeled as such in the UI where shown

## Distance points [V ICR 432 + result sheets]

60 points at the K-point; ski flying (K ≥ 185): **120** at K. Meter value:

| K range     | pts per m |
| ----------- | --------- |
| 75–79       | 2.2       |
| 80–99       | 2.0       |
| 100–134     | 1.8       |
| ≥ 185 (fly) | 1.2       |

Distance is measured in 0.5 m steps. Verified against Willingen 2026-01-31:
146.5 m @ K130 → 89.7 pts.

## Style points [V ICR 433 + FIS Judging Guidelines 2024]

Five judges, 0–20 in 0.5 steps; one highest and one lowest dropped; three
summed (max 60). Per-judge deduction caps: flight ≤ 5.0, landing ≤ 5.0 (missing
telemark ≈ 0.5–3.0), outrun ≤ 7.0 (fall ≈ 4–6).

**Game-side deduction model [~]** maps observables to deductions:
flight = 2.0·wobbleRMS + 0.12·|α−32°|avg + 1.2·(1−V-open avg); landing from
outcome + telemark quality (telemark (1−q)·1.5; landed-no-telemark 2.5; jump-out
2.0+; fall 4.5 + outrun 3.0; crash 5.0 + 6.0). Each judge adds seeded bias ±0.25,
rounds to 0.5. Calibration target: a clean telemark jump lands in the real
winners' band 55–58 of 60; falls sit ~11–16 per judge.

## Wind compensation (ruleset-fis-v2, ADR-0024)

Points = −mean headwind of the flight × slope × meter value; headwind subtracts, tailwind adds, both
alike. `slope` is how many metres of distance 1 m/s of headwind is worth on that hill in this game's
physics (`packages/hills/src/wind-slopes.ts`, provenance: measured in the game, not published, by
`cli.ts wind`): 2.1–3.2 m on the real large hills. On the flying hills the mean wind explains next to
nothing of the distance: Planica, Kulm and Vikersund have no wind points at all, Harrachov and Oberstdorf
about one per m/s. Hills without a
measurement use 2.3 (none from K 185).

Version 1 took the **published** head-wind factors of the FIS sheets with 1.5 times as much for a tailwind.
They are kept as `HillDefinition.scoring` (`provenance.scoring: verified`, a reference to the real hill)
and are not used: on large hills they took about twice what the wind had given. One flawless pilot in
260 winds, spread (σ) of the points that the wind alone leaves:

| Hill      | no compensation | published factors | measured slope |
| --------- | --------------- | ----------------- | -------------- |
| Frenštát  | 2.4             | 2.1               | 1.0            |
| Liberec   | 4.2             | 5.1               | 2.8            |
| Willingen | 4.9             | 6.7               | 4.2            |
| Planica   | 5.7             | 9.2               | 5.7            |

Published head factors [V], FIS Swiss-Timing Hill Data blocks 2024–2026:

| Hill                                               | K               | Factor | Sheets                                    |
| -------------------------------------------------- | --------------- | ------ | ----------------------------------------- |
| Vikersund / Planica / Kulm                         | 200             | 14.40  | WC 2025/26, SFWC 2024                     |
| Willingen                                          | 130             | 11.70  | WC sheets (0.86 m/s head × 11.70 → −10.1) |
| Bischofshofen / Zakopane / Sapporo / Oberstdorf DE | 125/125/123/120 | 10.80  | TOC 2025+26, WC 2025/26                   |
| Garmisch                                           | 125             | 10.44  | Neujahrsskispringen 2026                  |
| Oslo / Innsbruck / Lahti                           | 120/120/116     | 9.90   | WC 2024/25/26                             |

Points of version 1 are never ranked with those of version 2: records carry the version (`SCORING_RULES`),
the record book shows the best older result beside the medals, the server keeps older jumps in its store and
out of the hill records.

## Gate compensation

A start gate below the top one earns `metres × slope × meter value` points (Phase 18, ADR-0021).
`slope` is how many metres of distance a metre of inrun is worth on that hill in this game's physics
(`packages/hills/src/start-gates.ts`, provenance: measured in the game, not published); hills without
a measurement use 1.6. Points of a gate set by the jury always count. A gate asked for on top of it
earns 1.4 times as much, and only when the measured distance reaches 90 % of the hill size; both
numbers are game design, FIS asks for 95 % (ICR 422.1). Published gate factors (about 7–8 points per
metre on large hills) are not used, because skis in this game answer to a shorter inrun several times
less than real ones.

## Extremes and non-compliant hills

Extreme/sandbox profiles (`arcade`, `extreme`, fictional hills) still produce a
v1 score for comparability, but scores from them are labeled non-recordable
(ADR-0007): the deviation labels shown in the HUD ride along into results.
