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

## Wind compensation [V FIS 2009+; per-hill sheet factors, M22 pass]

Points = −mean wind along hill × factor; headwind (positive) subtracts, tailwind
adds at **1.5×** the headwind factor — confirmed directly off current sheets
(flying hills print 14.40 / 21.60). Since the M22 jury-sheet pass every real
catalog hill carries its **published** factor in `HillDefinition.scoring`
(`provenance.scoring: verified`); the interpolation ladder in `@esj/scoring` is
now only the [~] fallback for the fictional hills (proto-100 K90→8.00, the one
anchor that remains [V] there). Published head factors [V], FIS Swiss-Timing
Hill Data blocks 2024–2026:

| Hill                                               | K               | Factor | Sheets                                                 |
| -------------------------------------------------- | --------------- | ------ | ------------------------------------------------------ |
| Vikersund / Planica / Kulm                         | 200             | 14.40  | WC 2025/26, SFWC 2024                                  |
| Willingen                                          | 130             | 11.70  | WC sheets (0.86 m/s head × 11.70 → −10.1, unit-tested) |
| Bischofshofen / Zakopane / Sapporo / Oberstdorf DE | 125/125/123/120 | 10.80  | TOC 2025+26, WC 2025/26                                |
| Garmisch                                           | 125             | 10.44  | Neujahrsskispringen 2026                               |
| Oslo / Innsbruck / Lahti                           | 120/120/116     | 9.90   | WC 2024/25/26                                          |

The pass corrected a stale attribution: the pre-M22 ladder claimed K120→11.70
[V], but current K120 sheets (Holmenkollen, Bergisel) publish **9.90** — real
Oslo/Innsbruck jumps were over-compensated by ~18 % under the interpolation.
Historical sheets (2015/2020) also show the pre-2026 tailwind rule (17.42, not
1.5×), which is why factors are attached per hill with their sheet dates.
Gate compensation: see below.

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
