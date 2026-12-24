/**
 * Metres of distance that 1 m/s of mean headwind in the air is worth on a hill: measured
 * in this game's physics (Sport, one flawless pilot in 400 winds),
 * `node packages/headless/src/cli.ts wind`. Not a published figure: the wind factors of
 * FIS result sheets (`HillScoring.windFactorHeadMs`) belong to real jumpers and are about
 * twice as high on large hills; on flying hills the mean wind explains nothing here.
 */
export const WIND_SLOPE: Readonly<Record<string, number>> = {
  'alley-80': 1.63,
  'bischofshofen-142': 2.32,
  'engelberg-140': 3.03,
  'floe-70': 2.2,
  'frenstat-106': 2.45,
  'garmisch-142': 2.37,
  'harrachov-210': 1.09,
  'innsbruck-128': 2.26,
  'klopfer-235': 0.78,
  'kulm-235': -1.58,
  'lahti-130': 2.26,
  'liberec-136': 2.83,
  'lillehammer-140': 3.15,
  'moon-60': 0.78,
  'oberstdorf-137': 2.42,
  'oslo-134': 2.22,
  'planica-240': -0.65,
  'proto-100': 2.27,
  'rookie-valley': 0.11,
  'ruka-142': 2.13,
  'sapporo-137': 2.35,
  'vikersund-240': -2.89,
  'volcano-110': 2.77,
  'willingen-147': 2.1,
  'wisla-134': 2.86,
  'zakopane-140': 2.46,
};
