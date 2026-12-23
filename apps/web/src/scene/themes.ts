import type { HillTheme } from '@esj/hills';
import type { WeatherSpec } from '../game/weather.ts';

/**
 * Looks of the fictional places (Phase 8). Pure data: palettes, light and which
 * figures and plants dress the venue; `theme-props.ts` builds the big set
 * pieces. The simulation never sees any of it.
 */
export type PlantKind = 'spruce' | 'charred' | 'rocks' | 'cactus' | 'ice';
export type CrowdKind = 'people' | 'astronauts' | 'penguins';

export interface ThemeSpec {
  /** Terrain vertex colours: lit surface, shaded hollows, warm patches. */
  ground: [number, number, number];
  track: number;
  inrunTrack: number;
  /** The plane beyond the terrain; `glow` makes it shine by itself. */
  floor: { color: number; roughness: number; glow?: number };
  /** Distant peaks: foot, flank, cap. */
  peaks: [number, number, number];
  plants: PlantKind;
  crowd: CrowdKind;
  /** Jacket colours; absent = the winter palette. */
  crowdColors?: readonly number[];
  /** Light and sky for the 'auto' weather; an explicit pick still wins. */
  sky?: WeatherSpec;
  /** Accent of the badge and the start card (CSS). */
  accent: string;
}

/** The alpine winter venue every real hill uses. */
export const ALPINE: ThemeSpec = {
  ground: [0xeaf0f6, 0xc7d4e2, 0xf4f2ee],
  track: 0xf3f7fb,
  inrunTrack: 0xdbe8f5,
  floor: { color: 0xdfe7ef, roughness: 1 },
  peaks: [0x7b8c9c, 0x99a7b5, 0xeef2f6],
  plants: 'spruce',
  crowd: 'people',
  accent: '#79aaff',
};

export const THEMES: Record<HillTheme, ThemeSpec> = {
  moon: {
    ground: [0xa9abb0, 0x77797f, 0xbcbab5],
    track: 0xd9dbe0,
    inrunTrack: 0xc3c8d2,
    floor: { color: 0x7d7f85, roughness: 1 },
    peaks: [0x5e6066, 0x80828a, 0xa4a6ad],
    plants: 'rocks',
    crowd: 'astronauts',
    crowdColors: [0xf1f3f6, 0xe6e9ee, 0xdfe4ea, 0xf6f0e2],
    accent: '#b9c4ff',
    sky: {
      id: 'night',
      label: 'Lunar day',
      skyZenith: '#020309',
      skyHorizon: '#070a16',
      skyHaze: '#0c1122',
      fogColor: '#070a16',
      fogFarK: 1.6,
      sunColor: '#ffffff',
      sunIntensity: 3.4,
      sunAzimuthDeg: -62,
      sunElevationDeg: 34,
      hemiSky: '#8b97b8',
      hemiGround: '#5a5c63',
      hemiIntensity: 0.75,
      exposure: 1.1,
      snowfall: 0,
    },
  },
  volcano: {
    ground: [0x9a8c84, 0x675b57, 0xb08a76],
    track: 0xcfc7c0,
    inrunTrack: 0xc4bcb6,
    floor: { color: 0x5a4a45, roughness: 1 },
    peaks: [0x4a3e3b, 0x67544d, 0x8a6353],
    plants: 'charred',
    crowd: 'people',
    accent: '#ff8a3c',
    sky: {
      id: 'dusk',
      label: 'Eruption glow',
      skyZenith: '#4a2b3a',
      skyHorizon: '#cf6a3a',
      skyHaze: '#eb9550',
      fogColor: '#b0664a',
      fogFarK: 0.9,
      sunColor: '#ffb27a',
      sunIntensity: 2.3,
      sunAzimuthDeg: -75,
      sunElevationDeg: 22,
      hemiSky: '#ffc9a6',
      hemiGround: '#a06a54',
      hemiIntensity: 1.7,
      exposure: 1.3,
      snowfall: 0,
    },
  },
  canyon: {
    ground: [0xc9804f, 0x99552f, 0xdc9a63],
    track: 0xf2ead9,
    inrunTrack: 0xe6dcc6,
    floor: { color: 0xc07a4a, roughness: 1 },
    peaks: [0x8c4b2b, 0xb0633a, 0xcf8a58],
    plants: 'cactus',
    crowd: 'people',
    accent: '#ffb84d',
    sky: {
      id: 'clear',
      label: 'Canyon sun',
      skyZenith: '#3f86c8',
      skyHorizon: '#f0d3ac',
      skyHaze: '#f4dfc0',
      fogColor: '#ecd2ad',
      fogFarK: 1.1,
      sunColor: '#fff0d2',
      sunIntensity: 2.9,
      sunAzimuthDeg: -66,
      sunElevationDeg: 42,
      hemiSky: '#cfe2f5',
      hemiGround: '#b67a4e',
      hemiIntensity: 0.95,
      exposure: 1.08,
      snowfall: 0,
    },
  },
  arctic: {
    ground: [0xe9f5fb, 0xb4d6e8, 0xf6fbff],
    track: 0xf4fbff,
    inrunTrack: 0xa9dcf2,
    floor: { color: 0x14506e, roughness: 0.35 },
    peaks: [0x7fb4cf, 0xb5d9e8, 0xf2fbff],
    plants: 'ice',
    crowd: 'penguins',
    crowdColors: [0xffffff, 0xe9edf2], // the birds bring their own black and white
    accent: '#66e0ff',
    sky: {
      id: 'dusk',
      label: 'Polar evening',
      skyZenith: '#16264e',
      skyHorizon: '#7fb6cc',
      skyHaze: '#c9e6ea',
      fogColor: '#8fbfd0',
      fogFarK: 1.2,
      sunColor: '#ffe3c0',
      sunIntensity: 2.3,
      sunAzimuthDeg: -78,
      sunElevationDeg: 17,
      hemiSky: '#a9d2ec',
      hemiGround: '#7aa7bd',
      hemiIntensity: 1.1,
      exposure: 1.15,
      snowfall: 0,
    },
  },
};

export function themeOf(theme: HillTheme | undefined): ThemeSpec {
  return theme ? THEMES[theme] : ALPINE;
}
