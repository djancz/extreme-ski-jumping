/**
 * Moving through the menus with a controller (Phase 15). It works on the controls
 * that are on screen, in the order they are read, so every panel is reachable
 * without knowing about it here.
 */
export type PadCommand = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back';

const CONTROLS =
  'button:not(:disabled), select:not(:disabled), summary, a[href], input:not(:disabled):not([type="file"])';

function onScreen(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(CONTROLS)].filter((el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
  );
}

/** The control the controller is on, if any. */
function current(root: HTMLElement): HTMLElement | null {
  const el = document.activeElement;
  return el instanceof HTMLElement && root.contains(el) && el.matches(CONTROLS) ? el : null;
}

/** Set a value the way the browser does, so that React hears about it. */
function setInput(el: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function choose(el: HTMLSelectElement, step: 1 | -1, wrap: boolean): void {
  const n = el.options.length;
  for (let k = 1; k <= n; k++) {
    let i = el.selectedIndex + step * k;
    if (wrap) i = (i + n) % n;
    if (i < 0 || i >= n) return;
    if (el.options[i]!.disabled) continue;
    el.selectedIndex = i;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
}

/** Run a command; false when the menu has no use for it and the game may have it. */
export function padMenu(root: HTMLElement, cmd: PadCommand): boolean {
  const at = current(root);
  switch (cmd) {
    case 'up':
    case 'down': {
      const all = onScreen(root);
      if (all.length === 0) return false;
      const i = at ? all.indexOf(at) : -1;
      const to = i < 0 ? (cmd === 'down' ? 0 : all.length - 1) : i + (cmd === 'down' ? 1 : -1);
      const el = all[(to + all.length) % all.length]!;
      el.focus();
      el.scrollIntoView({ block: 'nearest' });
      return true;
    }
    case 'left':
    case 'right': {
      const step = cmd === 'right' ? 1 : -1;
      if (at instanceof HTMLSelectElement) choose(at, step, false);
      else if (at instanceof HTMLInputElement && at.type === 'range') {
        const by = Number(at.step) || 1;
        const v = Math.min(Number(at.max), Math.max(Number(at.min), Number(at.value) + by * step));
        setInput(at, String(v));
      } else return at !== null;
      return true;
    }
    case 'ok':
      if (!at) return false;
      if (at instanceof HTMLSelectElement) choose(at, 1, true);
      else at.click();
      return true;
    case 'back':
      if (!at) return false;
      at.blur();
      return true;
  }
}
