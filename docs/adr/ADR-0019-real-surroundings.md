# ADR-0019 — Real surroundings from open elevation data

- Status: accepted (2026-12-23), extends ADR-0008

## Context

All twenty real hills stood in the same made-up valley: seeded forest, eleven cone mountains, one
kind of steel inrun. What makes a venue recognisable is what stands around it. ADR-0008 allows
procedural content and CC0, public domain or MIT assets only, and no such source describes the
terrain of all twenty places: the public domain SRTM ends at 60° north, short of Lahti, Lillehammer
and Ruka.

## Decision

1. **Terrain from Copernicus DEM GLO-30**, 30 m, worldwide. Its licence allows adapting and passing
   the data on for free and asks for a fixed source notice and a disclaimer. ADR-0008 is widened to
   open data of this kind; the notice stands in `docs/ATTRIBUTIONS.md`.
2. **Baked, not fetched.** `packages/headless/src/surroundings/bake.ts` samples 256 rays × 72 rings
   out to 22 km around every table edge and keeps the spot of each cell that stands highest over the
   horizon, so skylines survive. The result is 38 kB per hill in `apps/web/public/terrain/`, loaded
   with the hill. The game never talks to a map or elevation service.
3. **Venues are data.** `packages/hills/src/venues.ts` holds position, bearing, inrun type,
   neighbouring jumps, landmarks and towns, with their sources. Builders exist per kind of thing,
   never per hill. The simulation does not read any of it.
4. **The jump stays the game's own.** The certified profile and the corridor around it are untouched;
   the generated hillside blends into the real terrain between about 45 and 300 m from the track. Both
   meet at the height of the run-out.
5. **Two passes.** The far land, the towns and the landmarks are drawn first with a camera that sees
   40 km and with haze from the weather; then depth is cleared and the venue drawn over it. The venue
   keeps its depth precision and its fog.
6. **Woods follow one rule** (`woods.ts`), evaluated per pixel for the far land and in TypeScript for
   the trees standing on the near slopes.

## Consequences

- Buildings are simplified by hand and recognisable, not measured. Where a neighbouring jump would
  stand under the judges' tower or in the view of the cameras, it moves outward.
- The first visit to a hill draws the generated hillside for a moment, then rebuilds with the real
  one. Without the file, or offline, the generated one stays.
- Adding a real hill means adding a venue and running the bake tool once with network access;
  `surroundings.test.ts` fails while either is missing.
- The terrain files are not covered by the MIT licence of the repository.
