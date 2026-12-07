/** Physical constants and unit helpers used across the simulation. */

/** Standard gravity (m/s²). */
export const GRAVITY = 9.81;

/** Air pressure at sea level (Pa), International Standard Atmosphere. */
export const PRESSURE_SEA_LEVEL = 101_325;

/** Dry air specific gas constant (J/(kg·K)). */
export const R_DRY_AIR = 287.052;

/**
 * Air density from altitude and temperature (ideal gas, ISA approximation).
 * @param altitudeM meters above sea level
 * @param temperatureC degrees Celsius
 */
export function airDensity(altitudeM: number, temperatureC: number): number {
  // Barometric formula for the pressure at altitude in the ISA troposphere.
  const tK = temperatureC + 273.15;
  const exponent = 5.2561;
  const pressure = PRESSURE_SEA_LEVEL * Math.pow(1 - 0.0000225577 * altitudeM, exponent);
  return pressure / (R_DRY_AIR * tK);
}
