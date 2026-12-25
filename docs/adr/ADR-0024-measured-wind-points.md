# ADR-0024: Wind points from what the wind does here

- Status: accepted
- Date: 2026-12-25

## Context

Wind compensation exists to make equal jumps in unequal winds come out alike. The game used the published
factors of the real hills (M22). They answer to real jumpers. Measured in the game, one flawless pilot
jumping in 260 winds got scores that lay further apart with those factors than without any, on 18 of the
20 real hills: 1 m/s of headwind in the air carries a Sport jump 2.1–3.2 m on large hills, the factors took
5.5–6.5 m for it; on flying hills they took 12 m for next to nothing.

## Decision

- **The slope is measured**, per hill, as the least squares line of the distance over the mean headwind of
  the flight, the very number the points go by (`packages/headless/src/wind-slopes.ts`, `cli.ts wind`,
  table in `packages/hills/src/wind-slopes.ts`). Head- and tailwind count alike.
- **No points where the wind gives nothing.** A negative slope is taken as zero: a headwind never earns
  points.
- **The published factors stay in the hill data** as verified reference values, unused.
- **The points have a version** (`SCORING_RULES`). Old and new ones are never ranked together; old records
  stay visible as such. Results of competitions, seasons and careers already booked stay as they are,
  because each event was decided within one set of rules.

## Consequences

- Totals of jumps in the usual headwind rise by a few points, so personal bests begin anew.
- A change of the Sport physics, or of the gusts, calls for a new table; a unit test on three hills with winds
  of its own notices when it no longer fits.
- The other physics profiles share the table. Their slopes are about a quarter lower (realistic profile),
  which is still much closer than the published factors were.
- The remaining spread comes from where on the slope the wind blows. A mean cannot see that, here as in
  reality.
