# ADR-0022: The daily challenge without a server

- Status: accepted
- Date: 2026-12-24

## Context

Friends want to compare one jump a day under the same conditions. There are no accounts and no
hosted server (game-design §14), and a claimed result is worth nothing without a proof.

## Decision

- **The date is the seed.** Hill, wind, judges, weather and start gate follow from the local calendar
  date alone (`apps/web/src/game/daily.ts`), so two computers agree without talking to each other. The
  twenty real hills take turns in blocks of twenty days.
- **Equal terms**: Sport physics, no assist, no abilities, the same wind in every attempt, no waiting for
  a better one. The player's own settings come back when they leave the mode.
- **Three attempts, the best counts.** An attempt is spent when the jumper leaves the bar, so closing the
  page does not give it back. Results have a table of their own and never enter the record boards.
- **A shared file holds the inputs, not the result**: the replay header and the command stream, some tens
  of kilobytes. Whoever opens it re-simulates the jump under the conditions of its day and scores it
  themselves; the trajectory for the ghost comes out of the same run. The config hash refuses jumps flown
  with assist, abilities or from another gate.
- The re-simulation moved from the server into `@esj/resim`, used by both sides.

## Consequences

- Nobody can claim a jump that was not flown. The number of attempts is only kept by the browser, so a
  determined player can have more of them; a server could count, a file cannot.
- Changing Sport physics, a hill or the scoring changes old days as well: a file from before the change
  may be refused or score differently. Such changes should be made knowingly.
- Players in different time zones meet the next day at different hours; a file from tomorrow opens.
