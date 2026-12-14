/**
 * Keyboard → intent mapping for the M5 prototype.
 *
 * Control scheme (documented in the HUD):
 *  Space      hold on inrun = crouch/charge; release near the edge = takeoff
 *  ↑ / ↓      raise / lower the ski line (pitch)
 *  V          hold = V-style open
 *  L          telemark stance before landing
 *  R          restart    C / 1…6 camera    O  debug overlay    P  record book
 *  T          replay theater (watch the last jump back)
 */

export interface InputHeld {
  crouchHeld: boolean;
  pitchUp: boolean;
  pitchDown: boolean;
  vOpen: boolean;
}

export interface InputQueued {
  /** Space released during inrun → takeoff press at the release moment. */
  takeoff: boolean;
  /** L pressed during flight → telemark stance. */
  telemark: boolean;
}

export interface InputBindings {
  onRestart(): void;
  onCycleCamera(): void;
  onSetCamera(index: number): void;
  onToggleOverlay(): void;
  onToggleStats(): void;
  onToggleTheater(): void;
}

const GAME_CODES = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'KeyW',
  'KeyS',
  'KeyV',
  'KeyB',
  'KeyL',
  'KeyT',
  'Enter',
  'KeyR',
  'KeyC',
  'KeyO',
  'KeyP',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'Digit6',
]);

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

export class InputController {
  readonly held: InputHeld = { crouchHeld: false, pitchUp: false, pitchDown: false, vOpen: false };
  readonly queued: InputQueued = { takeoff: false, telemark: false };

  private readonly bindings: InputBindings;
  private keydown = (e: KeyboardEvent): void => this.onKeyDown(e);
  private keyup = (e: KeyboardEvent): void => this.onKeyUp(e);

  constructor(bindings: InputBindings) {
    this.bindings = bindings;
  }

  attach(): void {
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
  }

  detach(): void {
    window.removeEventListener('keydown', this.keydown);
    window.removeEventListener('keyup', this.keyup);
  }

  /** Called by the engine after consuming edge-triggered intents. */
  clearQueued(): void {
    this.queued.takeoff = false;
    this.queued.telemark = false;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (isTextEntry(e.target)) return; // the pilot is writing, not jumping
    if (!GAME_CODES.has(e.code)) return;
    // Controls (buttons/selects) must not swallow game keys or double-fire.
    const t = e.target;
    if (t instanceof HTMLElement && (t.matches('button, select') || t.isContentEditable)) t.blur();
    e.preventDefault();
    if (e.repeat) return;
    switch (e.code) {
      case 'Space':
        this.held.crouchHeld = true;
        break;
      case 'ArrowUp':
      case 'KeyW':
        this.held.pitchUp = true;
        break;
      case 'ArrowDown':
      case 'KeyS':
        this.held.pitchDown = true;
        break;
      case 'KeyV':
        this.held.vOpen = true;
        break;
      case 'KeyB': // M18: primary telemark key — adjacent to Space/V cluster
      case 'KeyL':
      case 'Enter':
        this.queued.telemark = true;
        break;
      case 'KeyR':
        this.bindings.onRestart();
        break;
      case 'KeyC':
        this.bindings.onCycleCamera();
        break;
      case 'Digit1':
        this.bindings.onSetCamera(0);
        break;
      case 'Digit2':
        this.bindings.onSetCamera(1);
        break;
      case 'Digit3':
        this.bindings.onSetCamera(2);
        break;
      case 'Digit4':
        this.bindings.onSetCamera(3);
        break;
      case 'Digit5':
        this.bindings.onSetCamera(4);
        break;
      case 'Digit6':
        this.bindings.onSetCamera(5);
        break;
      case 'KeyO':
        this.bindings.onToggleOverlay();
        break;
      case 'KeyP':
        this.bindings.onToggleStats();
        break;
      case 'KeyT':
        this.bindings.onToggleTheater();
        break;
    }
  }

  // keyup has no typing guard on purpose: a key held while typing must
  // still release cleanly even if focus lands in a field before the lift.
  private onKeyUp(e: KeyboardEvent): void {
    if (!GAME_CODES.has(e.code)) return;
    e.preventDefault();
    switch (e.code) {
      case 'Space':
        this.held.crouchHeld = false;
        // One-key takeoff: releasing the crouch near the edge is the extension.
        this.queued.takeoff = true;
        break;
      case 'ArrowUp':
      case 'KeyW':
        this.held.pitchUp = false;
        break;
      case 'ArrowDown':
      case 'KeyS':
        this.held.pitchDown = false;
        break;
      case 'KeyV':
        this.held.vOpen = false;
        break;
    }
  }
}
