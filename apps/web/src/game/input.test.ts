import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS } from './bindings.ts';
import { InputController } from './input.ts';

/**
 * Minimal DOM stand-ins (the suite runs in Node): the controller only needs
 * window/document event targets, `document.visibilityState` and an
 * `HTMLElement` constructor for its focus-policy instanceof checks.
 */
class FakeElement {}
type Doc = EventTarget & { visibilityState: string };

function keyEvent(type: 'keydown' | 'keyup', code: string): Event {
  const e = new Event(type, { cancelable: true });
  Object.assign(e, { code, repeat: false }); // target = the dispatching window stub
  return e;
}

const noop = (): void => {};
const callbacks = {
  onKeyboard: () => {},
  onRestart: noop,
  onCycleCamera: noop,
  onSetCamera: noop,
  onToggleOverlay: noop,
  onToggleStats: noop,
  onToggleTheater: noop,
  onStartGate: () => {},
  onToggleRibbon: () => {},
  onToggleMute: noop,
};

describe('input focus-loss hygiene (Phase 7 review P10)', () => {
  let win: EventTarget;
  let doc: Doc;
  let input: InputController;
  const g = globalThis as Record<string, unknown>;

  beforeEach(() => {
    win = new EventTarget();
    doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    g['window'] = win;
    g['document'] = doc;
    g['HTMLElement'] = FakeElement;
    input = new InputController(DEFAULT_BINDINGS, callbacks);
    input.attach();
  });

  afterEach(() => {
    input.detach();
    delete g['window'];
    delete g['document'];
    delete g['HTMLElement'];
  });

  it('press scheme (default): the key-down is the primary action, the release nothing', () => {
    win.dispatchEvent(keyEvent('keydown', 'Space'));
    expect(input.queued.primary).toBe(true);
    win.dispatchEvent(keyEvent('keyup', 'Space'));
    expect(input.queued.takeoff).toBe(false);
  });

  it('classic hold scheme: a real hold released by keyup queues the takeoff press', () => {
    input.setTakeoffScheme('hold');
    win.dispatchEvent(keyEvent('keydown', 'Space'));
    expect(input.held.crouchHeld).toBe(true);
    win.dispatchEvent(keyEvent('keyup', 'Space'));
    expect(input.held.crouchHeld).toBe(false);
    expect(input.queued.takeoff).toBe(true);
  });

  it('a hold consumed as go/telemark never becomes a classic takeoff on release', () => {
    input.setTakeoffScheme('hold');
    win.dispatchEvent(keyEvent('keydown', 'Space'));
    input.consumeHold();
    win.dispatchEvent(keyEvent('keyup', 'Space'));
    expect(input.queued.takeoff).toBe(false);
  });

  it('window blur drops every hold without firing a takeoff', () => {
    input.setTakeoffScheme('hold');
    win.dispatchEvent(keyEvent('keydown', 'Space'));
    win.dispatchEvent(keyEvent('keydown', 'ArrowUp'));
    win.dispatchEvent(keyEvent('keydown', 'KeyV'));
    win.dispatchEvent(new Event('blur'));
    expect(input.held).toEqual({
      crouchHeld: false,
      pitchUp: false,
      pitchDown: false,
      vOpen: false,
    });
    expect(input.queued.takeoff).toBe(false);
    // The keyup that arrives after refocus is no longer a "real hold" release.
    win.dispatchEvent(keyEvent('keyup', 'Space'));
    expect(input.queued.takeoff).toBe(false);
  });

  it('a hidden tab drops holds; a visible-state change does not', () => {
    win.dispatchEvent(keyEvent('keydown', 'ArrowDown'));
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(input.held.pitchDown).toBe(true);
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(input.held.pitchDown).toBe(false);
  });

  it('detach removes the focus-loss listeners', () => {
    input.detach();
    input.held.pitchUp = true;
    win.dispatchEvent(new Event('blur'));
    expect(input.held.pitchUp).toBe(true);
    input.attach(); // afterEach detaches again
  });
});
