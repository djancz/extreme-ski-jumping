import { isProfileId, type AssistLevel, type ProfileId } from '@esj/sim';
import { CAMERA_MODES, type CameraMode, type QualityTier } from '../scene/scene.ts';
import { isBalanceControl, type BalanceControl } from './balance.ts';
import { decodeBindings, type BindingMap } from './bindings.ts';
import { CAREER_STORAGE_KEY, decodeCareer, startCareer, type CareerState } from './career.ts';
import { DEFAULT_DIFFICULTY, isDifficultyTier, type DifficultyTier } from './difficulty.ts';
import { isFlightControlMode, type FlightControlMode } from './flight-control.ts';
import { decodeTweaks, type GraphicsTweaks } from './graphics.ts';
import { isWeatherId, type WeatherId } from './weather.ts';

/**
 * The player's choices in localStorage. Private mode can throw on any access;
 * the choice then lasts for the tab, and nothing else changes.
 */

/** localStorage when the page may use it (private mode can throw on access). */
export function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Store a choice; false when it did not reach the storage. */
export function storePref(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function dropPref(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* private mode */
  }
}

const oneOf =
  <T extends string>(values: readonly T[], fallback: T) =>
  (v: string | null): T =>
    (values as readonly (string | null)[]).includes(v) ? (v as T) : fallback;

/** A key of its own since Phase 8: whatever was stored before Sport existed was
 *  a choice between the old profiles, so everyone starts on Sport once. */
export function readProfilePref(): ProfileId {
  const v = readPref('esj-physics');
  return isProfileId(v) ? v : 'sport';
}

/** Flight controls of the balance profiles (Phase 8). */
export function readBalanceControl(): BalanceControl {
  const v = readPref('esj-balance-control');
  return isBalanceControl(v) ? v : 'keys';
}

export const readCameraPref = (): CameraMode =>
  oneOf<CameraMode>(CAMERA_MODES, 'side')(readPref('esj-camera'));

export const readQuality = (): QualityTier =>
  oneOf<QualityTier>(['low', 'medium', 'high'], 'medium')(readPref('esj-quality'));

export const readAssist = (): AssistLevel =>
  oneOf<AssistLevel>(['off', 'standard', 'beginner'], 'off')(readPref('esj-assist'));

export const readGraphics = (): GraphicsTweaks => decodeTweaks(readPref('esj-graphics'));

export const readBindings = (): BindingMap => decodeBindings(readPref('esj-keys'));

/** Flight steering device (M17): keyboard keys, pointer-follow, pointer-drag. */
export function readFlightControl(): FlightControlMode {
  const v = readPref('esj-flight-control');
  return isFlightControlMode(v) ? v : 'hold';
}

export function readDifficulty(): DifficultyTier {
  const v = readPref('esj-difficulty');
  return isDifficultyTier(v) ? v : DEFAULT_DIFFICULTY;
}

export function readWeatherPref(): 'auto' | WeatherId {
  const v = readPref('esj-weather');
  return v !== null && isWeatherId(v) ? v : 'auto';
}

/** M39 sandbox seed input (persisted like the other knobs). */
export function readProcSeed(): number {
  const v = Number(readPref('esj-proc-seed'));
  return v >= 0 && v <= 0xffffffff && Number.isFinite(v) ? Math.round(v) : 42;
}

/**
 * Load the career profile; `fresh` starts a new one instead. The wall clock
 * enters ONCE, at profile creation (persistence layer only — the records.ts
 * tsMs precedent), so different installs draw different seasons; every event
 * seed thereafter derives from the stored seed and the career replays.
 */
export function readCareerStore(fresh = false): CareerState {
  const c = fresh ? null : decodeCareer(readPref(CAREER_STORAGE_KEY));
  return c ?? startCareer((5150000 + (Date.now() % 10_000_000) * 7919) >>> 0);
}
