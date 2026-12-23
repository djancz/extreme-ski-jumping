/**
 * Browser storage the E2E pages start with. One place, so the default suite and
 * the `@heavy` specs differ only in what is named here.
 */
const ORIGIN = `http://localhost:${Number(process.env['ESJ_E2E_WEB_PORT'] ?? 5173)}`;

/**
 * Phase 7: the feature suites predate the one-button scheme and script the
 * CLASSIC controls — hold-and-release takeoff, manual V, direct pitch keys,
 * no start bar — and the full (always-on) HUD, all still shipped as player
 * options. The default scheme has
 * its own spec (controls.spec.ts), which starts from empty storage.
 */
const CLASSIC: Record<string, string> = {
  // Forty rivals on the air take ten minutes; broadcast.spec.ts turns them on.
  'esj-show': 'off',
  'esj-takeoff': 'hold',
  'esj-vstyle': 'manual',
  'esj-startbar': 'off',
  'esj-flight-control': 'keyboard',
  'esj-hud': 'full',
  // The default game is Sport since Phase 8 (balance.spec.ts); the feature
  // suites script the older kinematic flight.
  'esj-physics': 'realistic',
};

/**
 * The `@heavy` specs draw two or three games at once in software. They check rooms,
 * scores and boards, never pixels, so they use the cheapest picture the player can
 * choose: half the CPU time to start a page, a quarter per frame (2026-12-23).
 */
const LIGHT_GRAPHICS: Record<string, string> = {
  'esj-quality': 'low',
  'esj-graphics': '{"renderScale":"0.5","dressing":"off","snow":"off"}',
};

function storage(items: Record<string, string>) {
  const localStorage = Object.entries(items).map(([name, value]) => ({ name, value }));
  return { cookies: [], origins: [{ origin: ORIGIN, localStorage }] };
}

/**
 * What the other specs draw with: the low tier at half resolution, with stands,
 * trees and snowfall in place. Software rendering of the full picture is several
 * times slower; the specs about the picture itself (graphics, perf) use
 * `CLASSIC_FULL`.
 */
const TEST_GRAPHICS: Record<string, string> = {
  'esj-quality': 'low',
  'esj-graphics': '{"renderScale":"0.5"}',
};

export const CLASSIC_CONTROLS = storage({ ...CLASSIC, ...TEST_GRAPHICS });
export const CLASSIC_FULL = storage(CLASSIC);
export const CLASSIC_LIGHT = storage({ ...CLASSIC, ...LIGHT_GRAPHICS });
/** A first visit, except for the cheapest picture. */
export const FIRST_VISIT = storage({ ...LIGHT_GRAPHICS, 'esj-show': 'off' });
/** The same with the broadcast of the rivals' jumps, as the game ships. */
export const ON_AIR = storage(LIGHT_GRAPHICS);
