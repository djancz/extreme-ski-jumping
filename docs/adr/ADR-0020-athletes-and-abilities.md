# ADR-0020 — An invented World Cup field with zero-sum abilities

- Status: accepted (2026-12-23), extends ADR-0015

## Context

Rivals were forty invented names without faces, and every jumper flew the same. Players want to
choose who they jump as, and a field that resembles the one on television. Names and likenesses of
living athletes are protected; a game that used them without consent has been taken off the market
before (Hamburg, FIFA World Cup 2002).

## Decision

1. **Altered names, no likenesses.** `@esj/athletes` holds fifty men and forty women. Nations and
   order follow the real standings of 20 December 2026; the names are altered, looks and traits are
   drawn from a seed. No faces, sponsors, logos or real team kits. The interface says that these are
   not real people. Players may write their own names; those stay in their browser or in a file they
   pass on themselves.
2. **Four traits, −2 to +2, always adding up to zero:** takeoff, flight, stability, landing. One
   function in the simulation (`applyAbilities`) turns them into profile numbers. All zeros returns
   the profile itself, so plain jumps, old replays and calibration anchors stay bit for bit.
3. **A trade, not a gift.** Stability and landing pay off mostly when something goes wrong, so each
   also carries a little: less drag, a longer float. `abilities-balance.test.ts` holds every two-point
   trade within 2.5 % of the points in practised hands on a small, a large and a flying hill.
4. **How strong a rival is** comes from the standings, through the pilot skill ladder of ADR-0015.
   Traits only shape how they jump.
5. **Boards per jumper.** A personal best belongs to the jumper who made it, the hill record names
   its holder. Entries from before belong to the player's own jumper.
6. **Rooms fly on equal terms** unless the host allows abilities. Traits are part of the config hash
   and of the submission; the server refuses ones that do not add up, were not flown, or are not
   allowed in the room, and repeats the jump with them.
7. **Careers begun with the older circuit keep it** to their end; new ones take the new field.

## Consequences

- An altered name can still remind of somebody. The list is one file and quick to exchange.
- In less steady hands a trade against stability costs more, up to about 4 % on flying hills. That is
  the character of such a jumper, stated by the bar in the menu, not a hidden handicap.
- Looks travel in rooms and replays as flat data that every client checks field by field; they never
  touch a result.
