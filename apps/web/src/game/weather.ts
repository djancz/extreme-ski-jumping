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
  /** 0..1 cloud cover, and how far the lit side takes the horizon's colour. */
  clouds: number;
  cloudTint: number;
  /** Glow of the sky around the sun; 0..1 brightness of the stars. */
  sunGlow: number;
  stars: number;
  /** Illuminance of the floodlights along the hill; none by day. */
  flood?: number;
}

export const WEATHERS: Record<WeatherId, WeatherSpec> = {
  clear: {
    id: 'clear',
    label: msg('Clear noon'),
    skyZenith: '#2f6fc4',
    skyHorizon: '#a9cdee',
    skyHaze: '#d3e4f3',
    fogColor: '#a9cdee',
    fogFarK: 1.15,
    sunColor: '#fff1da',
    sunIntensity: 4.0,
    // Phase 7: three-quarter side light from uphill — the old front light
    // (sun behind the cameras) flattened the snow into one grey plane.
    sunAzimuthDeg: -70,
    sunElevationDeg: 38,
    hemiSky: '#a9cbf7',
    hemiGround: '#c2d0df',
    hemiIntensity: 1.6,
    exposure: 0.9,
    snowfall: 0,
    clouds: 0.34,
    cloudTint: 0.12,
    sunGlow: 0.9,
    stars: 0,
  },
  morning: {
    id: 'morning',
    label: msg('Morning'),
    skyZenith: '#5f93d4',
    skyHorizon: '#f0dcc4',
    skyHaze: '#f6e6cf',
    fogColor: '#ead9c6',
    fogFarK: 0.95,
    sunColor: '#ffd3a0',
    sunIntensity: 4.3,
    sunAzimuthDeg: -82,
    sunElevationDeg: 18,
    hemiSky: '#bcd2f2',
    hemiGround: '#cfc6bd',
    hemiIntensity: 1.75,
    exposure: 0.95,
    snowfall: 0,
    clouds: 0.42,
    cloudTint: 0.35,
    sunGlow: 1,
    stars: 0,
  },
  overcast: {
    id: 'overcast',
    label: msg('Overcast'),
    skyZenith: '#95a3b1',
    skyHorizon: '#c9d2da',
    skyHaze: '#d2dae0',
    fogColor: '#c9d2da',
    fogFarK: 0.6,
    sunColor: '#e6ecf2',
    sunIntensity: 1.5,
    sunAzimuthDeg: -60,
    sunElevationDeg: 50,
    hemiSky: '#dfe7ef',
    hemiGround: '#b4bfc9',
    hemiIntensity: 2.7,
    exposure: 0.92,
    snowfall: 0.12,
    clouds: 1,
    cloudTint: 0.5,
    sunGlow: 0.15,
    stars: 0,
  },
  dusk: {
    id: 'dusk',
    label: msg('Dusk'),
    skyZenith: '#26386a',
    skyHorizon: '#f0a56c',
    skyHaze: '#f5bd86',
    fogColor: '#d9a07c',
    fogFarK: 0.7,
    sunColor: '#ffb27c',
    sunIntensity: 2.7,
    // From the valley, but on the cameras' side of the hill.
    sunAzimuthDeg: 62,
    sunElevationDeg: 9,
    hemiSky: '#8ba4dc',
    hemiGround: '#8f93b0',
    // Phase 8: enough sky light that the jumper, seen against the low sun, is a
    // body and not a silhouette — balance has to be readable at every hour.
    hemiIntensity: 1.9,
    exposure: 0.98,
    snowfall: 0,
    clouds: 0.5,
    cloudTint: 0.45,
    sunGlow: 1,
    stars: 0.15,
  },
  night: {
    id: 'night',
    label: msg('Night (floodlit)'),
    skyZenith: '#070d1c',
    skyHorizon: '#182641',
    skyHaze: '#22324e',
    fogColor: '#182641',
    fogFarK: 0.6,
    sunColor: '#a8c0ff', // moonlight
    sunIntensity: 0.4,
    sunAzimuthDeg: 30,
    sunElevationDeg: 62,
    hemiSky: '#4a66a0',
    hemiGround: '#2a3850',
    hemiIntensity: 0.75,
    exposure: 1.1,
    flood: 2.8,
    snowfall: 0,
    clouds: 0.25,
    cloudTint: 0.85,
    sunGlow: 0.1,
    stars: 1,
  },
  snowfall: {
    id: 'snowfall',
    label: msg('Snowfall'),
    skyZenith: '#8592a0',
    skyHorizon: '#cbd4dc',
    skyHaze: '#d5dce2',
    fogColor: '#ccd5dc',
    fogFarK: 0.5,
    sunColor: '#e9eff5',
    sunIntensity: 1.3,
    sunAzimuthDeg: -55,
    sunElevationDeg: 50,
    hemiSky: '#dfe6ee',
    hemiGround: '#b3bdc7',
    hemiIntensity: 2.7,
    exposure: 0.92,
    snowfall: 1,
    clouds: 1,
    cloudTint: 0.6,
    sunGlow: 0.05,
    stars: 0,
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
