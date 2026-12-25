/**
 * Metres of distance that one metre of inrun is worth on a hill: measured in this
 * game's physics (Sport, 200 jumps from the top gate and from the eighth one below it),
 * `node packages/headless/src/cli.ts gates`. Not a published figure: the gate factors of
 * FIS result sheets answer to real skis and are several times higher.
 */
export const START_GATE_SLOPE: Readonly<Record<string, number>> = {
  'alley-80': 1.04,
  'bischofshofen-142': 1.62,
  'engelberg-140': 2.09,
  'floe-70': 1.26,
  'frenstat-106': 1.56,
  'garmisch-142': 1.59,
  'harrachov-210': 2.69,
  'innsbruck-128': 1.45,
  'klopfer-235': 3.0,
  'kulm-235': 2.2,
  'lahti-130': 1.38,
  'liberec-136': 1.52,
  'lillehammer-140': 2.13,
  'moon-60': 1.42,
  'oberstdorf-137': 1.44,
  'oslo-134': 1.47,
  'planica-240': 2.21,
  'proto-100': 0.99,
  'rookie-valley': 0.4,
  'ruka-142': 2.25,
  'sapporo-137': 1.46,
  'vikersund-240': 2.3,
  'volcano-110': 1.17,
  'willingen-147': 1.62,
  'wisla-134': 2.03,
  'zakopane-140': 1.58,
};
