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
  require(g.tableAngleDeg > g.landingAngleAtKDeg ||
    true, `${def.id}: (informational) table angle typically shallower than landing`);
  require(g.tableAngleDeg >= 5 && g.tableAngleDeg <= 12, `${def.id}: tableAngleDeg out of range`);
  require(g.tableLengthM >= 1 && g.tableLengthM <= 12, `${def.id}: tableLengthM out of range`);
  require(g.landingAngleAtKDeg >
    g.tableAngleDeg, `${def.id}: landing angle at K must be steeper than the table angle`);
  require(g.landingEndAngleDeg >
    g.landingAngleAtKDeg, `${def.id}: landing must steepen toward the outrun (end angle > K angle)`);
  require(g.landingEndAngleDeg <= 40, `${def.id}: landingEndAngleDeg implausibly steep`);
  require(g.outrunArcRadiusM > 5, `${def.id}: outrunArcRadiusM too small`);
  require(g.outrunFlatLengthM >= 10, `${def.id}: outrunFlatLengthM too short to stop safely`);
  require(def.environment.altitudeM >= 0 &&
    def.environment.altitudeM < 4000, `${def.id}: altitudeM`);
  require(def.environment.temperatureC > -40 &&
    def.environment.temperatureC < 25, `${def.id}: temperatureC`);

  // FIS takeoff-table constraint for real-world hills (9.7–11°).
  if (['normal', 'large', 'flying'].includes(def.category)) {
    require(g.tableAngleDeg >= 9.7 &&
      g.tableAngleDeg <= 11, `${def.id}: real hills must honor the FIS 9.7–11° table angle`);
  }
}
