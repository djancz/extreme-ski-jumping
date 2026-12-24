/**
 * Where the real hills stand (Phase 12): position, direction of the jump, how the
 * inrun is built, what stands around. Presentation data only; the simulation never
 * reads it, so a wrong bearing can spoil a view but never a jump.
 *
 * Provenance: positions and bearings are read off OpenStreetMap (© OpenStreetMap
 * contributors), landmark coordinates off Wikipedia and Nominatim; the churches of
 * Oberstdorf and Partenkirchen and the two Lahti masts are placed by eye [~]. The table edge is the lower
 * end of the mapped inrun, good to some tens of metres [~]. Building shapes are
 * simplified by hand after photographs [~].
 */

/** Looks of an inrun. `slope` lies on the hillside, the rest stand on their own. */
export type InrunStyle =
  'slope' | 'truss' | 'tower' | 'leaning' | 'bergisel' | 'olympia' | 'holmenkollen';

export type LandmarkKind =
  | 'jested'
  | 'cross'
  | 'church'
  | 'abbey'
  | 'mast'
  | 'lookout'
  | 'tv-tower'
  | 'stave-church'
  | 'hall';

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface VenueLandmark extends GeoPoint {
  kind: LandmarkKind;
  name: string;
  heightM: number;
}

/** Another jump of the same venue, as seen from this one. */
export interface VenueNeighbour extends GeoPoint {
  /** Its table edge is at `lat`/`lon`. */
  kM: number;
  headingDeg: number;
}

export interface HillVenue extends GeoPoint {
  /** Compass bearing of the jump, downhill. */
  headingDeg: number;
  inrun: InrunStyle;
  neighbours: readonly VenueNeighbour[];
  landmarks: readonly VenueLandmark[];
  /** Built-up areas: centre and radius. */
  towns: readonly (GeoPoint & { radiusM: number })[];
  /** Chairlift beside the hill: which side of the jump it runs on. */
  lift?: 'left' | 'right';
  /** Lakes and sea in view: open water or ice. */
  water: 'open' | 'frozen';
  /** Upper limit of the forest (m a.s.l.) and how wooded the slopes are, 0..1. */
  treelineM: number;
  forest: number;
}

const near = (lat: number, lon: number, kM: number, headingDeg: number): VenueNeighbour => ({
  lat,
  lon,
  kM,
  headingDeg,
});
const town = (lat: number, lon: number, radiusM: number) => ({ lat, lon, radiusM });

export const VENUES: Readonly<Record<string, HillVenue>> = {
  'liberec-136': {
    lat: 50.73193,
    lon: 14.99533,
    headingDeg: 25.6,
    inrun: 'truss',
    neighbours: [near(50.73219, 14.99522, 90, 26.8)],
    landmarks: [
      // Mountain hotel and transmitter on the summit of Ještěd, 94 m.
      { kind: 'jested', name: 'Ještěd', lat: 50.73222, lon: 14.98528, heightM: 94 },
      { kind: 'hall', name: 'Liberec', lat: 50.76972, lon: 15.05833, heightM: 65 },
    ],
    towns: [town(50.7667, 15.0567, 3200), town(50.745, 15.02, 900)],
    lift: 'left',
    water: 'frozen',
    treelineM: 1250,
    forest: 0.62,
  },
  'harrachov-210': {
    lat: 50.76613,
    lon: 15.42835,
    headingDeg: 350.4,
    inrun: 'slope',
    neighbours: [
      near(50.76653, 15.42883, 125, 347.9),
      near(50.76828, 15.43151, 90, 20.5),
      near(50.76795, 15.43181, 70, 11),
    ],
    landmarks: [],
    towns: [town(50.7731, 15.4289, 700)],
    lift: 'left',
    water: 'frozen',
    treelineM: 1250,
    forest: 0.78,
  },
  'frenstat-106': {
    lat: 49.53927,
    lon: 18.19673,
    headingDeg: 74.1,
    inrun: 'truss',
    neighbours: [],
    landmarks: [],
    towns: [town(49.5483, 18.2108, 1500)],
    lift: 'right',
    water: 'frozen',
    treelineM: 1300,
    forest: 0.6,
  },
  'innsbruck-128': {
    lat: 47.24746,
    lon: 11.3998,
    headingDeg: 354.2,
    inrun: 'bergisel',
    neighbours: [],
    landmarks: [
      { kind: 'church', name: 'Wilten', lat: 47.2541, lon: 11.39838, heightM: 45 },
      { kind: 'abbey', name: 'Dom St. Jakob', lat: 47.26936, lon: 11.39421, heightM: 50 },
    ],
    towns: [town(47.265, 11.395, 2600), town(47.27, 11.43, 1700)],
    water: 'open',
    treelineM: 1850,
    forest: 0.6,
  },
  'garmisch-142': {
    lat: 47.47966,
    lon: 11.11954,
    headingDeg: 316,
    inrun: 'olympia',
    neighbours: [
      near(47.48018, 11.11941, 80, 322),
      near(47.48097, 11.11875, 43, 321),
      near(47.48105, 11.1187, 20, 323),
    ],
    landmarks: [{ kind: 'church', name: 'Partenkirchen', lat: 47.4925, lon: 11.107, heightM: 50 }],
    towns: [town(47.4935, 11.1, 1700)],
    water: 'frozen',
    treelineM: 1800,
    forest: 0.6,
  },
  'oberstdorf-137': {
    lat: 47.40485,
    lon: 10.29451,
    headingDeg: 310.1,
    inrun: 'tower',
    neighbours: [
      near(47.40484, 10.29401, 95, 314.8),
      near(47.40507, 10.2924, 56, 341),
      near(47.40524, 10.29248, 40, 333.5),
      near(47.40541, 10.29248, 20, 331.5),
    ],
    landmarks: [{ kind: 'church', name: 'Oberstdorf', lat: 47.4098, lon: 10.2786, heightM: 72 }],
    towns: [town(47.411, 10.279, 1000)],
    water: 'frozen',
    treelineM: 1750,
    forest: 0.55,
  },
  'klopfer-235': {
    lat: 47.37626,
    lon: 10.26812,
    headingDeg: 133,
    inrun: 'leaning',
    neighbours: [],
    landmarks: [],
    towns: [],
    lift: 'left',
    water: 'frozen',
    treelineM: 1750,
    forest: 0.7,
  },
  'bischofshofen-142': {
    lat: 47.41512,
    lon: 13.20582,
    headingDeg: 101.2,
    inrun: 'slope',
    neighbours: [near(47.4153, 13.2063, 70, 82.8)],
    landmarks: [
      { kind: 'church', name: 'Bischofshofen', lat: 47.41451, lon: 13.21856, heightM: 40 },
    ],
    towns: [town(47.4172, 13.2194, 1200)],
    water: 'open',
    treelineM: 1750,
    forest: 0.65,
  },
  'kulm-235': {
    lat: 47.54592,
    lon: 13.9945,
    headingDeg: 338,
    inrun: 'slope',
    neighbours: [],
    landmarks: [],
    towns: [town(47.555, 13.9292, 900), town(47.5605, 13.995, 500)],
    lift: 'right',
    water: 'frozen',
    treelineM: 1750,
    forest: 0.58,
  },
  'planica-240': {
    lat: 46.47669,
    lon: 13.71865,
    headingDeg: 104,
    inrun: 'slope',
    neighbours: [
      near(46.47829, 13.71978, 125, 73),
      near(46.47817, 13.72023, 95, 75),
      near(46.4776, 13.721, 72, 87),
      near(46.47744, 13.72098, 56, 87),
      near(46.47718, 13.72163, 28, 91),
    ],
    landmarks: [{ kind: 'church', name: 'Rateče', lat: 46.49638, lon: 13.71467, heightM: 35 }],
    towns: [town(46.4981, 13.7161, 500)],
    water: 'frozen',
    treelineM: 1650,
    forest: 0.66,
  },
  'engelberg-140': {
    lat: 46.81453,
    lon: 8.40402,
    headingDeg: 358,
    inrun: 'slope',
    neighbours: [],
    landmarks: [{ kind: 'abbey', name: 'Engelberg', lat: 46.82056, lon: 8.40972, heightM: 48 }],
    towns: [town(46.8205, 8.4035, 1000)],
    lift: 'left',
    water: 'frozen',
    treelineM: 1850,
    forest: 0.55,
  },
  'zakopane-140': {
    lat: 49.27806,
    lon: 19.96367,
    headingDeg: 7.8,
    inrun: 'slope',
    neighbours: [
      near(49.27844, 19.96864, 95, 349.5),
      near(49.27867, 19.9683, 65, 346.3),
      near(49.27888, 19.9681, 35, 339.7),
    ],
    landmarks: [
      // The iron cross on Giewont, 15 m.
      { kind: 'cross', name: 'Giewont', lat: 49.25056, lon: 19.93389, heightM: 15 },
    ],
    towns: [town(49.296, 19.952, 1900)],
    lift: 'left',
    water: 'frozen',
    treelineM: 1500,
    forest: 0.62,
  },
  'wisla-134': {
    lat: 49.62895,
    lon: 18.91541,
    headingDeg: 349.5,
    inrun: 'slope',
    neighbours: [],
    landmarks: [],
    towns: [town(49.651, 18.8686, 1400)],
    lift: 'right',
    water: 'frozen',
    treelineM: 1350,
    forest: 0.72,
  },
  'oslo-134': {
    lat: 59.96447,
    lon: 10.66617,
    headingDeg: 121,
    inrun: 'holmenkollen',
    neighbours: [near(59.96676, 10.67559, 95, 107)],
    landmarks: [
      {
        kind: 'stave-church',
        name: 'Holmenkollen kapell',
        lat: 59.96566,
        lon: 10.67233,
        heightM: 28,
      },
    ],
    towns: [
      town(59.95, 10.7, 2200),
      town(59.925, 10.735, 4200),
      town(59.945, 10.65, 1500),
      town(59.94, 10.78, 2200),
    ],
    water: 'open',
    treelineM: 750,
    forest: 0.6,
  },
  'lillehammer-140': {
    lat: 61.12607,
    lon: 10.48978,
    headingDeg: 241,
    inrun: 'slope',
    neighbours: [near(61.12572, 10.4894, 90, 241.5)],
    landmarks: [{ kind: 'church', name: 'Lillehammer', lat: 61.11151, lon: 10.46449, heightM: 45 }],
    towns: [town(61.115, 10.465, 1700)],
    lift: 'left',
    water: 'frozen',
    treelineM: 950,
    forest: 0.62,
  },
  'vikersund-240': {
    lat: 59.93798,
    lon: 10.00756,
    headingDeg: 280.4,
    inrun: 'slope',
    neighbours: [near(59.93692, 10.0059, 105, 281), near(59.9375, 10.0051, 65, 280.3)],
    landmarks: [],
    towns: [town(59.9667, 9.9833, 1200)],
    lift: 'right',
    water: 'frozen',
    treelineM: 800,
    forest: 0.72,
  },
  'lahti-130': {
    lat: 60.98385,
    lon: 25.62842,
    headingDeg: 114.1,
    inrun: 'tower',
    neighbours: [near(60.98404, 25.6287, 90, 114.3), near(60.98411, 25.6292, 64, 114.2)],
    landmarks: [
      // The two radio masts above the town, 150 m.
      { kind: 'mast', name: 'Lahti', lat: 60.97965, lon: 25.6441, heightM: 150 },
      { kind: 'mast', name: 'Lahti', lat: 60.9795, lon: 25.649, heightM: 150 },
      { kind: 'church', name: 'Ristinkirkko', lat: 60.98564, lon: 25.65706, heightM: 40 },
    ],
    towns: [town(60.984, 25.657, 2300), town(60.97, 25.63, 1200)],
    water: 'frozen',
    treelineM: 900,
    forest: 0.66,
  },
  'ruka-142': {
    lat: 66.17042,
    lon: 29.14674,
    headingDeg: 294.5,
    inrun: 'tower',
    neighbours: [near(66.1729, 29.146, 64, 300)],
    landmarks: [],
    towns: [town(66.166, 29.14, 600)],
    lift: 'left',
    water: 'frozen',
    treelineM: 400,
    forest: 0.62,
  },
  'sapporo-137': {
    lat: 43.05075,
    lon: 141.28684,
    headingDeg: 81.5,
    inrun: 'slope',
    neighbours: [],
    landmarks: [{ kind: 'tv-tower', name: 'Sapporo', lat: 43.06111, lon: 141.35639, heightM: 147 }],
    towns: [
      town(43.062, 141.353, 4600),
      town(43.045, 141.31, 1300),
      town(43.075, 141.3, 2200),
      town(43.03, 141.36, 3000),
    ],
    lift: 'left',
    water: 'open',
    treelineM: 1000,
    forest: 0.7,
  },
  'willingen-147': {
    lat: 51.27553,
    lon: 8.61308,
    headingDeg: 114.2,
    inrun: 'tower',
    neighbours: [],
    landmarks: [
      { kind: 'lookout', name: 'Hochheideturm', lat: 51.27846, lon: 8.59976, heightM: 59 },
    ],
    towns: [town(51.295, 8.608, 1000)],
    lift: 'right',
    water: 'frozen',
    treelineM: 1100,
    forest: 0.72,
  },
};

const R_EARTH = 6_371_000;

/** Metres east and north of `from` (flat map; the venues span a few kilometres). */
export function eastNorth(from: GeoPoint, to: GeoPoint): { e: number; n: number } {
  const rad = Math.PI / 180;
  return {
    e: (to.lon - from.lon) * rad * R_EARTH * Math.cos(from.lat * rad),
    n: (to.lat - from.lat) * rad * R_EARTH,
  };
}

/** Position relative to the table edge: metres down the jump and to its right. */
export function alongRight(v: HillVenue, p: GeoPoint): { along: number; right: number } {
  const { e, n } = eastNorth(v, p);
  const a = (v.headingDeg * Math.PI) / 180;
  return {
    along: e * Math.sin(a) + n * Math.cos(a),
    right: e * Math.cos(a) - n * Math.sin(a),
  };
}

/** The inverse: the place `along`/`right` metres from the table edge. */
export function placeAt(v: HillVenue, along: number, right: number): GeoPoint {
  const a = (v.headingDeg * Math.PI) / 180;
  const e = along * Math.sin(a) + right * Math.cos(a);
  const n = along * Math.cos(a) - right * Math.sin(a);
  const rad = Math.PI / 180;
  return {
    lat: v.lat + n / R_EARTH / rad,
    lon: v.lon + e / (R_EARTH * Math.cos(v.lat * rad)) / rad,
  };
}
