import type { HillDefinition } from './types.ts';

function require(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`Invalid hill: ${msg}`);
}

/** Structural/config sanity; throws on contradictory definitions. */
export function validateHill(def: HillDefinition): void {
  const g = def.geometry;
  require(def.kM > 0, `${def.id}: kM must be > 0`);
  require(def.hsM > def.kM, `${def.id}: hsM (${def.hsM}) must exceed kM (${def.kM})`);
  require(g.inrunAngleDeg >= 5 && g.inrunAngleDeg <= 40, `${def.id}: inrunAngleDeg out of range`);
  require(g.inrunLengthM > 0, `${def.id}: inrunLengthM must be > 0`);
  require(g.inrunFrictionMu > 0.005 &&
    g.inrunFrictionMu < 0.3, `${def.id}: inrunFrictionMu implausible`);
  require(g.transitionRadiusM > 1, `${def.id}: transitionRadiusM too small`);
  require(g.tableAngleDeg >= 5 && g.tableAngleDeg <= 12, `${def.id}: tableAngleDeg out of range`);
  require(g.tableLengthM >= 1 && g.tableLengthM <= 12, `${def.id}: tableLengthM out of range`);

  // Real landing hills: steep breakover below the knoll, flattening toward the outrun.
  require(g.landingAngleAtKDeg >
    g.tableAngleDeg, `${def.id}: landing angle at K must be steeper than the table angle`);
  require(g.landingStartAngleDeg >
    g.landingAngleAtKDeg, `${def.id}: real landing hills flatten downward — start angle (knoll) must exceed K angle`);
  require(g.landingStartAngleDeg <= 40, `${def.id}: landingStartAngleDeg implausibly steep`);

  require(g.outrunArcRadiusM > 5, `${def.id}: outrunArcRadiusM too small`);
  require(g.outrunFlatLengthM >= 10, `${def.id}: outrunFlatLengthM too short to stop safely`);
  // The barometric formula in @esj/shared holds for the whole troposphere, so
  // up to the highest summit on Earth.
  require(def.environment.altitudeM >= 0 &&
    def.environment.altitudeM < 9000, `${def.id}: altitudeM`);
  require(def.environment.temperatureC > -40 &&
    def.environment.temperatureC < 25, `${def.id}: temperatureC`);
  if (def.scoring) {
    require(def.scoring.windFactorHeadMs > 4 &&
      def.scoring.windFactorHeadMs <
        25, `${def.id}: windFactorHeadMs implausible (published sheets run 8–15 pts per m/s)`);
  }

  for (const z of def.windZones ?? []) {
    require(z.fromM >= 0 &&
      z.toM > z.fromM &&
      z.toM <= def.hsM * 1.2, `${def.id}: wind zone ${z.fromM}–${z.toM} m out of range`);
    require(Math.abs(z.alongMs ?? 0) <= 15 &&
      Math.abs(z.upMs ?? 0) <= 12, `${def.id}: wind zone implausibly strong`);
    require(z.periodS === undefined || z.periodS >= 1, `${def.id}: wind zone period < 1 s`);
  }
  if (def.glide) {
    const { bandDeg, settleM, flareM } = def.glide;
    require(bandDeg >= 15 && bandDeg <= 40, `${def.id}: glide band out of range`);
    require(settleM > 0 && flareM > 0, `${def.id}: glide distances must be > 0`);
    require(settleM + flareM < def.hsM * 0.9, `${def.id}: glide leaves no room to glide`);
  }

  // FIS takeoff-table constraint for real-world hills: 9.7–11° by the older
  // rule, up to 11.5° on currently certified hills (Lillehammer, Predazzo).
  if (['normal', 'large', 'flying'].includes(def.category)) {
    require(g.tableAngleDeg >= 9.7 &&
      g.tableAngleDeg <= 11.5, `${def.id}: real hills must honor the FIS 9.7–11.5° table angle`);
  }
}
