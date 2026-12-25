# Asset Attributions

All third-party visual/audio assets used in Extreme Ski Jumping must be listed here with
license and source before they are committed. The project baseline is **procedural
generation and CC0 / clearly-permitted content only** (ADR-0008).

## Policy

- Accepted licenses: CC0, public domain, MIT-licensed graphics, or assets we generate
  procedurally in code.
- Open data that may be adapted and redistributed with a fixed source notice (Copernicus DEM), when
  the notice stands in this file.
- Every entry needs: asset, source URL, license, usage, date added.
- AI-generated assets with unclear provenance are **not** accepted.

## Assets

| Asset                                                                    | Source                                                                                           | License                                          | Used for                                      | Added      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------ | --------------------------------------------- | ---------- |
| Terrain around the real hills (`apps/web/public/terrain/*.bin`)          | Copernicus DEM GLO-30, https://copernicus-dem-30m.s3.amazonaws.com                               | Copernicus WorldDEM-30 licence, notice below     | Mountains, lakes and slopes around 20 hills   | 2026-12-23 |
| Positions and bearings of the hills (`packages/hills/src/venues.ts`)     | https://www.openstreetmap.org                                                                    | © OpenStreetMap contributors, ODbL               | Placing hills, landmarks and towns            | 2026-12-23 |
| Crowd sounds (`apps/web/public/sounds/*.mp3`), mixed by `sounds/bake.ts` | BigSoundBank by Joseph Sardin, https://bigsoundbank.com, nos. 2968, 0021, 0236, 0237, 1049, 0316 | CC0 1.0 (https://bigsoundbank.com/licenses.html) | Murmur, applause, roar, calls, horns, rattles | 2026-12-24 |

### Notice for the terrain files

The terrain files are adapted data: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and
© Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA;
all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation
do not incur any liability for any use of the Copernicus WorldDEM-30. Whoever passes these files on
is bound by the same terms; the MIT licence of this repository does not cover them.

## Candidates under evaluation (not yet used)

- Kenney.nl asset packs (CC0) — UI icons, character sprites/models
- Poly Haven (CC0) — HDRIs for environment lighting, textures
- ambientCG (CC0) — snow/environment textures
