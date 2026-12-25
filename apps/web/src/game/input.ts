/**
 * Keyboard → intent mapping (M5; M42: data-driven, remappable).
 *
 * All key assignments live in `bindings.ts` as data; this controller just
 * interprets the map. The defaults reproduce the historical scheme exactly,
 * so an untouched install plays identically to every earlier milestone.
 *
 * Control-scheme documentation moved to the HUD (it renders the live map).
 *
 * Accessibility focus policy (M42) — the load-bearing rules:
 *  1. Keys typed into fields are TEXT, not game input (see isTextEntry).
 *  2. While a button/summary holds focus, Space/Enter belong to the CONTROL
 *     — keyboard users must be able to activate menus (screen-reader and
 *     keyboard-only navigation is worthless if Space crouches instead).
 *  3. While a select holds focus, Enter/arrows belong to the select (options
 *     cycle with arrows, Enter opens the list); Space deliberately stays a
 *     GAME key so a dropdown used mid-session cannot swallow the next
 *     crouch. While a slider (input[type=range]) holds focus, the arrows
 *     belong to the slider — before M42 sliders were keyboard-unreachable.
 *  4. Escape on any such control returns focus to the game.
 *  5. Mouse users never lose game keys: pointer-up blurs buttons/selects/
 *     summaries, so a clicked dropdown cannot swallow the next Space.
 *  6. During remap capture the whole game keyboard is paused — the Controls
 *     panel owns every key until it accepts, refuses or cancels.
 */

import { boundCodes, flattenBindings, type BindAction, type BindingMap } from './bindings.ts';
import type { TakeoffScheme } from './controls.ts';

/** Keys released into hold state or a queue, exactly like before. */
export interface InputHeld {
  crouchHeld: boolean;
  pitchUp: boolean;
  pitchDown: boolean;
  vOpen: boolean;
}

export interface InputQueued {
  /** Phase 7: the primary (crouch-bound) key went down — go · jump · land ·
   *  again; the engine decides which by phase (controls.ts primaryAction). */
  primary: boolean;
  /** Takeoff press: queued by the engine from `primary` ('press' scheme) or
   *  by the release of a real hold ('hold' scheme). */
  takeoff: boolean;
  /** Telemark key pressed during flight → telemark stance. */
  telemark: boolean;
}

export interface InputBindings {
  /** A key was used: the on-screen hints name keys again. */
  onKeyboard(): void;
  onRestart(): void;
  onCycleCamera(): void;
  onSetCamera(index: number): void;
  onToggleOverlay(): void;
  onToggleStats(): void;
  onToggleTheater(): void;
  onToggleMute(): void;
  onToggleRibbon(): void;
  /** Start gate by one: +1 further down the inrun, −1 back up. */
  onStartGate(by: number): void;
}

/** Keys a focused control must keep for its own operation (M42 rule 2–3). */
function controlOwnedKey(target: HTMLElement, code: string): boolean {
  if (target.matches('button, summary, a[href], input[type="color"]'))
    return code === 'Space' || code === 'Enter';
  if (target.matches('select'))
    return code === 'Enter' || code === 'ArrowUp' || code === 'ArrowDown'; // Space stays GAME
  if (target.matches('input[type="range"]'))
    return code.startsWith('Arrow') || code === 'Home' || code === 'End';
  return false;
}

/** Keys typed into a field are TEXT, not game input. This guard is load
 *  bearing, not comfort: room codes are drawn from letters that double as
 *  game keys (V, R, C, B, L, T…), so without it typing a code swallows its
 *  own characters (preventDefault) and fires restarts/cameras/panels
 *  mid-code — joining by typed code corrupts itself. */
function isTextEntry(t: EventTarget | null): boolean {
  return (
    t instanceof HTMLElement &&
    (t.matches('input[type="text"], input[type="number"], textarea') || t.isContentEditable)
  );
}

function controlTarget(t: EventTarget | null): HTMLElement | null {
  return t instanceof HTMLElement &&
    t.matches('button, select, summary, a[href], input[type="range"], input[type="color"]')
    ? t
    : null;
}

export class InputController {
  readonly held: InputHeld = { crouchHeld: false, pitchUp: false, pitchDown: false, vOpen: false };
  readonly queued: InputQueued = { primary: false, takeoff: false, telemark: false };
  private takeoffScheme: TakeoffScheme = 'press';

  private readonly callbacks: InputBindings;
  private flat: Record<string, BindAction>;
  private gameCodes: Set<string>;
  private capturing = false;
  private keydown = (e: KeyboardEvent): void => this.onKeyDown(e);
  private keyup = (e: KeyboardEvent): void => this.onKeyUp(e);
  private pointerUp = (e: PointerEvent): void => this.onPointerUp(e);
  private windowBlur = (): void => this.releaseAll();
  private visibility = (): void => {
    if (document.visibilityState === 'hidden') this.releaseAll();
  };

  constructor(bindings: BindingMap, callbacks: InputBindings) {
    this.callbacks = callbacks;
    this.flat = flattenBindings(bindings);
    this.gameCodes = boundCodes(bindings);
  }

  /** Live swap from the Controls panel (never resets hold state mid-press). */
  setBindings(bindings: BindingMap): void {
    this.flat = flattenBindings(bindings);
    this.gameCodes = boundCodes(bindings);
  }

  /** Phase 7: in 'press' the key-down is the takeoff (via `primary`); in the
   *  classic 'hold' scheme the RELEASE of a real hold is. */
  setTakeoffScheme(scheme: TakeoffScheme): void {
    this.takeoffScheme = scheme;
  }

  /** The engine consumed this press as go/again/telemark: its release must
   *  not also become a (classic-scheme) takeoff. */
  consumeHold(): void {
    this.held.crouchHeld = false;
  }

  /** While true the game keyboard is paused for remap capture (rule 6). */
  setCapture(active: boolean): void {
    this.capturing = active;
    if (active) this.releaseAll(); // a captured remap must not strand a hold on the old key
  }

  /**
   * Drop every hold and queued press without firing anything. Called when
   * the window loses focus or the tab hides (Phase 7 review P10): the keyup
   * of a key held across an alt-tab never reaches us, so ↑/V/Space used to
   * stay "held" forever. A release here is NOT a takeoff press.
   */
  releaseAll(): void {
    this.held.crouchHeld = false;
    this.held.pitchUp = false;
    this.held.pitchDown = false;
    this.held.vOpen = false;
    this.clearQueued();
  }

  attach(): void {
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    window.addEventListener('pointerup', this.pointerUp);
    window.addEventListener('blur', this.windowBlur);
    document.addEventListener('visibilitychange', this.visibility);
  }

  detach(): void {
    window.removeEventListener('keydown', this.keydown);
    window.removeEventListener('keyup', this.keyup);
    window.removeEventListener('pointerup', this.pointerUp);
    window.removeEventListener('blur', this.windowBlur);
    document.removeEventListener('visibilitychange', this.visibility);
  }

  /** Called by the engine after consuming edge-triggered intents. */
  clearQueued(): void {
    this.queued.primary = false;
    this.queued.takeoff = false;
    this.queued.telemark = false;
  }

  private onKeyDown(e: KeyboardEvent): void {
    this.callbacks.onKeyboard();
    if (isTextEntry(e.target)) return; // the pilot is writing, not jumping
    if (this.capturing) return; // the remap panel owns the keyboard
    const ctrl = controlTarget(e.target);
    if (ctrl && controlOwnedKey(ctrl, e.code)) return; // the control owns this key
    if (e.code === 'Escape') {
      if (ctrl) ctrl.blur(); // Escape hands focus back to the game
      return;
    }
    const action = this.flat[e.code];
    if (!action || !this.gameCodes.has(e.code)) return;
    // Controls (buttons/selects) must not swallow game keys or double-fire.
    if (ctrl) ctrl.blur();
    e.preventDefault();
    if (e.repeat) return;
    this.fire(action);
  }

  /** An action goes down: from a key, or from a controller button. */
  fire(action: BindAction): void {
    if (this.capturing) return;
    switch (action) {
      case 'crouch':
        this.held.crouchHeld = true;
        this.queued.primary = true;
        break;
      case 'pitchUp':
        this.held.pitchUp = true;
        break;
      case 'pitchDown':
        this.held.pitchDown = true;
        break;
      case 'vOpen':
        this.held.vOpen = true;
        break;
      case 'telemark':
        this.queued.telemark = true;
        break;
      case 'restart':
        this.callbacks.onRestart();
        break;
      case 'cycleCamera':
        this.callbacks.onCycleCamera();
        break;
      case 'camera1':
        this.callbacks.onSetCamera(0);
        break;
      case 'camera2':
        this.callbacks.onSetCamera(1);
        break;
      case 'camera3':
        this.callbacks.onSetCamera(2);
        break;
      case 'camera4':
        this.callbacks.onSetCamera(3);
        break;
      case 'camera5':
        this.callbacks.onSetCamera(4);
        break;
      case 'camera6':
        this.callbacks.onSetCamera(5);
        break;
      case 'overlay':
        this.callbacks.onToggleOverlay();
        break;
      case 'stats':
        this.callbacks.onToggleStats();
        break;
      case 'theater':
        this.callbacks.onToggleTheater();
        break;
      case 'mute':
        this.callbacks.onToggleMute();
        break;
      case 'ribbon':
        this.callbacks.onToggleRibbon();
        break;
      case 'gateLower':
        this.callbacks.onStartGate(1);
        break;
      case 'gateRaise':
        this.callbacks.onStartGate(-1);
        break;
    }
  }

  // keyup has no typing guard on purpose: a key held while typing must
  // still release cleanly even if focus lands in a field before the lift.
  private onKeyUp(e: KeyboardEvent): void {
    const action = this.flat[e.code];
    if (!action || !this.gameCodes.has(e.code)) return;
    // Mirrors the focus policy: never preventDefault a key a focused control
    // needs (that would eat the button's Space-activation).
    const ctrl = controlTarget(e.target);
    if (!(ctrl && controlOwnedKey(ctrl, e.code))) e.preventDefault();
    this.release(action);
  }

  /** An action that can be held is let go. */
  release(action: BindAction): void {
    switch (action) {
      case 'crouch':
        // Only a release of a REAL hold is the extension cue: a Space lifted
        // off a focused button (rule 2 skipped its keydown) must not fire a
        // phantom takeoff mid-inrun — but the hold still clears below.
        if (this.held.crouchHeld && this.takeoffScheme === 'hold') this.queued.takeoff = true;
        this.held.crouchHeld = false;
        break;
      case 'pitchUp':
        this.held.pitchUp = false;
        break;
      case 'pitchDown':
        this.held.pitchDown = false;
        break;
      case 'vOpen':
        this.held.vOpen = false;
        break;
      default:
        break;
    }
  }

  private onPointerUp(e: PointerEvent): void {
    // Mouse users never strand focus on a control (rule 5): after clicking
    // a button/select/summary, game keys must work again immediately.
    const t = e.target;
    if (t instanceof HTMLElement && t.matches('button, select, summary')) t.blur();
  }
}
