import { hashString } from '@esj/shared';
import { msg } from '../i18n.ts';

/**
 * Weather & time-of-day (M26): a presentation-only condition layer.
 *
 * Honest scope (and deliberate invariant): weather NEVER touches @esj/sim.
 * The wind the jumper actually fights comes from the seeded sim field and is
 * shown separately in the HUD; weather only restages light, sky, fog and
 * snowfall around it. That keeps every calibration anchor, replay and record
 * valid across weathers — the physics you watch back in the theater is the
 * physics you flew, whatever the sky looked like.
 *
 * Selection is deterministic: 'auto' derives from the hill id alone
 * (stable identity per hill, reproducible in tests — deliberately not the
 * wall clock). Players can pin a condition; the pin persists locally.
 */

export type WeatherId = 'clear' | 'morning' | 'overcast' | 'dusk' | 'night' | 'snowfall';

export interface WeatherSpec {
  id: WeatherId;
  label: string;
  /** Sky gradient: zenith → horizon → ground haze (CSS hex, horizon ≈ fog). */
  skyZenith: string;
  skyHorizon: string;
  skyHaze: string;
  /** Scene fog color (usually the horizon color) and far-plane scale. */
  fogColor: string;
  fogFarK: number;
  /** Key light: direction is composed around the hill's framing offset. */
  sunColor: string;
  sunIntensity: number;
  /** Degrees: azimuth from the side toward the camera, elevation above horizon. */
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
  /** 0..1 snowfall density (0 = none). */
  snowfall: number;
}

export const WEATHERS: Record<WeatherId, WeatherSpec> = {
  clear: {
    id: 'clear',
    label: msg('Clear noon'),
    skyZenith: '#5f92cc',
    skyHorizon: '#bdd7ee',
    skyHaze: '#dbe6ef',
    fogColor: '#bdd7ee',
    fogFarK: 1,
    sunColor: '#fff2df',
    sunIntensity: 2.8,
    // Phase 7: three-quarter side light from uphill — the old front light
    // (sun behind the cameras) flattened the snow into one grey plane.
    sunAzimuthDeg: -70,
    sunElevationDeg: 38,
    hemiSky: '#d2e6ff',
    hemiGround: '#a9bccf',
    hemiIntensity: 1.0,
    exposure: 1.12,
    snowfall: 0,
  },
  morning: {
    id: 'morning',
    label: msg('Morning'),
    skyZenith: '#7ba3d8',
    skyHorizon: '#e8d9c8',
    skyHaze: '#efe4d6',
    fogColor: '#e3d9cd',
    fogFarK: 0.85,
    sunColor: '#ffdcae',
    sunIntensity: 2.4,
    sunAzimuthDeg: -82,
    sunElevationDeg: 18,
    hemiSky: '#d8e4f4',
    hemiGround: '#a8a89c',
    hemiIntensity: 1.0,
    exposure: 1.18,
    snowfall: 0,
  },
  overcast: {
    id: 'overcast',
    label: msg('Overcast'),
    skyZenith: '#8d99a6',
    skyHorizon: '#c2ccd4',
    skyHaze: '#ccd4da',
    fogColor: '#c2ccd4',
    fogFarK: 0.6,
    sunColor: '#dfe6ec',
    sunIntensity: 1.1,
    sunAzimuthDeg: -60,
    sunElevationDeg: 50,
    hemiSky: '#dde4ea',
    hemiGround: '#98a4ae',
    hemiIntensity: 1.55,
    exposure: 1.2,
    snowfall: 0.12,
  },
  dusk: {
    id: 'dusk',
    label: msg('Dusk'),
    skyZenith: '#2c3f66',
    skyHorizon: '#e2a06a',
    skyHaze: '#8d6a58',
    fogColor: '#b08568',
    fogFarK: 0.5,
    sunColor: '#ff9e5e',
    sunIntensity: 1.7,
    // From the valley, but on the cameras' side of the hill.
    sunAzimuthDeg: 62,
    sunElevationDeg: 9,
    hemiSky: '#5f6f92',
    hemiGround: '#6d5a4e',
    // Phase 8: enough sky light that the jumper, seen against the low sun, is a
    // body and not a silhouette — balance has to be readable at every hour.
    hemiIntensity: 1.22,
    exposure: 1.33,
    snowfall: 0,
  },
  night: {
    id: 'night',
    label: msg('Night (floodlit)'),
    skyZenith: '#0b1220',
    skyHorizon: '#20304c',
    skyHaze: '#2a3a52',
    fogColor: '#20304c',
    fogFarK: 0.45,
    sunColor: '#a8c0ff', // moonlight
    sunIntensity: 0.5,
    sunAzimuthDeg: 30,
    sunElevationDeg: 62,
    hemiSky: '#35507c',
    hemiGround: '#1d2836',
    hemiIntensity: 0.85,
    exposure: 1.45,
    snowfall: 0,
  },
  snowfall: {
    id: 'snowfall',
    label: msg('Snowfall'),
    skyZenith: '#7c8794',
    skyHorizon: '#c9d2d9',
    skyHaze: '#d4dbe0',
    fogColor: '#cdd6dc',
    fogFarK: 0.55,
    sunColor: '#e8eef4',
    sunIntensity: 1.0,
    sunAzimuthDeg: -55,
    sunElevationDeg: 50,
    hemiSky: '#dde3e8',
    hemiGround: '#9aa4ad',
    hemiIntensity: 1.5,
    exposure: 1.2,
    snowfall: 1,
  },
};

export const WEATHER_IDS = Object.keys(WEATHERS) as WeatherId[];

export function isWeatherId(v: string): v is WeatherId {
  return (WEATHER_IDS as string[]).includes(v);
}

/**
 * Auto-look: the hill keeps a stable weather identity, derived from the hill
 * id alone (reproducible everywhere — deliberately not the wall clock). The
 * table leans clear/morning with weather in the mix.
 */
/** Phase 7: auto leans on the conditions that show the venue best (clear,
 *  morning, dusk); grey overcast/snowfall stay in the mix but are rare, and
 *  night is a deliberate pick only. */
const AUTO_TABLE: WeatherId[] = [
  'clear',
  'morning',
  'clear',
  'dusk',
  'clear',
  'morning',
  'overcast',
  'clear',
  'morning',
  'snowfall',
  'dusk',
  'clear',
];

export function weatherForAuto(hillId: string): WeatherId {
  return AUTO_TABLE[hashString('weather:' + hillId) % AUTO_TABLE.length]!;
}
