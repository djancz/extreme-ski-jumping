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

## Wind compensation [V FIS 2009+; sheet factors per hill]

Points = −mean wind along hill × factor; headwind (positive) subtracts, tailwind
adds at **1.5×** the headwind factor (current 2026 sheets). Real anchors [V]:
K90→8.00, K120→11.70, K125→10.80, K130→11.70 pts/(m/s); Willingen 0.86 m/s head
× 11.70 → −10.1 (unit-tested). Between anchors the factor is interpolated **[~]**;
beyond K130 it is capped (flying-hill sheets not captured in this research pass)
and hills K > 130 carry a `~` note until the Phase-2 measured-profile pass
attaches published per-hill factors to the hill definitions.

## Gate compensation

Not modeled in v1 — every jump starts from the same gate, so the correction is a
constant. When hill start-gates become a gameplay feature, gate points follow
ICR 432bis (points per metre of inrun, 95 %-of-HS rule).

## Extremes and non-compliant hills

Extreme/sandbox profiles (`arcade`, `extreme`, fictional hills) still produce a
v1 score for comparability, but scores from them are labeled non-recordable
(ADR-0007): the deviation labels shown in the HUD ride along into results.
