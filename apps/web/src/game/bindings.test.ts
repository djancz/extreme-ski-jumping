import { describe, expect, it } from 'vitest';
import {
  ACTION_LABELS,
  BIND_ACTIONS,
  DEFAULT_BINDINGS,
  REBINDABLE_CODES,
  boundCodes,
  codeLabel,
  customActions,
  customSummary,
  decodeBindings,
  encodeBindings,
  flattenBindings,
  isBindAction,
  labelList,
  withBinding,
  type BindingMap,
} from './bindings.ts';

const clone = (): BindingMap => {
  const m = {} as BindingMap;
  for (const a of BIND_ACTIONS) m[a] = [...DEFAULT_BINDINGS[a]];
  return m;
};

describe('default bindings (M42)', () => {
  it('cover every game key the old hardcoded switch knew', () => {
    // Historical GAME_CODES minus KeyM (mute lived outside the controller —
    // it is inside the data now, which is the point).
    const legacy = [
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
      'KeyM',
      'Digit1',
      'Digit2',
      'Digit3',
      'Digit4',
      'Digit5',
      'Digit6',
    ];
    const bound = boundCodes(DEFAULT_BINDINGS);
    for (const c of legacy) expect(bound.has(c), `default map misses ${c}`).toBe(true);
    expect(bound.has('KeyG'), 'flight ribbon toggle (Phase 8)').toBe(true);
    for (const c of ['ArrowLeft', 'ArrowRight']) expect(bound.has(c), 'start gate').toBe(true);
    expect(bound.size).toBe(legacy.length + 3); // nothing else snuck in
  });

  it('maps each code to exactly the action the switch fired', () => {
    const flat = flattenBindings(DEFAULT_BINDINGS);
    expect(flat['Space']).toBe('crouch');
    expect(flat['KeyW']).toBe('pitchUp');
    expect(flat['KeyS']).toBe('pitchDown');
    expect(flat['KeyV']).toBe('vOpen');
    expect(flat['KeyB']).toBe('telemark');
    expect(flat['Enter']).toBe('telemark');
    expect(flat['KeyM']).toBe('mute');
    expect(flat['Digit4']).toBe('camera4');
  });

  it('starts with zero conflicts and zero custom actions', () => {
    expect(customActions(DEFAULT_BINDINGS)).toEqual([]);
    const flat = flattenBindings(DEFAULT_BINDINGS);
    expect(Object.keys(flat)).toHaveLength(
      BIND_ACTIONS.reduce((n, a) => n + DEFAULT_BINDINGS[a].length, 0),
    );
  });
});

describe('withBinding — refuse, never steal', () => {
  it('replaces the whole key list of an action with the one pressed key', () => {
    const r = withBinding(DEFAULT_BINDINGS, 'pitchUp', 'KeyJ');
    expect(r.error).toBeNull();
    expect(r.map.pitchUp).toEqual(['KeyJ']);
    expect(flattenBindings(r.map)['ArrowUp']).toBeUndefined(); // alias dropped
    expect(flattenBindings(r.map)['KeyJ']).toBe('pitchUp');
  });

  it('keeps the old alias when the action already had one — remap is explicit', () => {
    // crouch→J frees Space: another action may then claim it.
    const freed = withBinding(DEFAULT_BINDINGS, 'crouch', 'KeyJ').map;
    const r = withBinding(freed, 'telemark', 'Space');
    expect(r.error).toBeNull();
    expect(r.map.telemark).toEqual(['Space']);
  });

  it('refuses a key owned by another action, naming the owner', () => {
    const r = withBinding(DEFAULT_BINDINGS, 'telemark', 'KeyV');
    expect(r.map).toBe(DEFAULT_BINDINGS); // untouched on refusal
    expect(r.error).toContain('V');
    expect(r.error).toContain(ACTION_LABELS['vOpen']);
  });

  it('accepts re-binding a key to its own action (no self-conflict)', () => {
    expect(withBinding(DEFAULT_BINDINGS, 'telemark', 'KeyB').error).toBeNull();
  });

  it('refuses reserved codes: Tab, Escape, modifiers, function keys', () => {
    for (const code of ['Tab', 'Escape', 'Backspace', 'ShiftLeft', 'F5', 'MetaLeft']) {
      expect(REBINDABLE_CODES.has(code)).toBe(false);
      const r = withBinding(DEFAULT_BINDINGS, 'stats', code);
      expect(r.error, code).toContain('reserved');
    }
  });

  it('never mutates the input map', () => {
    const t = clone();
    withBinding(t, 'restart', 'KeyZ');
    expect(t.restart).toEqual(['KeyR']);
  });
});

describe('codec — persistence must survive junk', () => {
  it('round-trips customized maps and stores defaults as {}', () => {
    expect(encodeBindings(DEFAULT_BINDINGS)).toBe('{}');
    const m = clone();
    m.telemark = ['KeyK'];
    m.crouch = ['KeyJ', 'KeyH'];
    expect(decodeBindings(encodeBindings(m))).toEqual(m);
    expect(encodeBindings(m)).toBe('{"crouch":["KeyJ","KeyH"],"telemark":["KeyK"]}');
  });

  it('leaves a key claimed before the start gates existed with its owner', () => {
    const m = decodeBindings('{"crouch":["ArrowRight"]}');
    expect(m.crouch).toEqual(['ArrowRight']);
    expect(m.gateRaise).toEqual([]);
  });

  it('degrades corrupt storage to the defaults', () => {
    expect(decodeBindings(null)).toEqual(DEFAULT_BINDINGS);
    expect(decodeBindings('not json')).toEqual(DEFAULT_BINDINGS);
    expect(decodeBindings('[]')).toEqual(DEFAULT_BINDINGS);
    expect(decodeBindings('"crouch"')).toEqual(DEFAULT_BINDINGS);
  });

  it('drops unknown actions, unknown codes and empty lists', () => {
    const decoded = decodeBindings(
      '{"telemark":["KeyK"],"gravity":["KeyJ"],"pitchUp":["Tab"],"vOpen":[],"nope":1}',
    );
    expect(decoded.telemark).toEqual(['KeyK']);
    expect(decoded.pitchUp).toEqual(DEFAULT_BINDINGS.pitchUp); // Tab refused → default
    expect(decoded.vOpen).toEqual(DEFAULT_BINDINGS.vOpen); // empty refused → default
  });

  it('a key the player already uses is never taken by the new ribbon toggle', () => {
    const map = decodeBindings(JSON.stringify({ telemark: ['KeyG'] }));
    expect(map.telemark).toEqual(['KeyG']);
    expect(map.ribbon).toEqual([]);
  });

  it('resolves stored conflicts first-wins in action order', () => {
    // A hand-edited file giving Space to BOTH crouch and telemark: the
    // earlier action keeps it, the later loses it.
    const decoded = decodeBindings('{"telemark":["Space"],"crouch":["Space"]}');
    expect(decoded.crouch).toEqual(['Space']);
    expect(decoded.telemark).toEqual([]);
    expect(flattenBindings(decoded)['Space']).toBe('crouch');
  });
});

describe('labels', () => {
  it('formats codes for humans', () => {
    expect(codeLabel('KeyW')).toBe('W');
    expect(codeLabel('Digit3')).toBe('3');
    expect(codeLabel('ArrowUp')).toBe('↑');
    expect(codeLabel('Space')).toBe('Space');
    expect(codeLabel('KeyZZ')).toBe('KeyZZ'); // unknown passes through
  });

  it('lists action keys, and says — when nothing is bound', () => {
    expect(labelList(DEFAULT_BINDINGS, 'pitchUp')).toBe('↑/W');
    expect(labelList(DEFAULT_BINDINGS, 'telemark')).toBe('B/L/Enter');
    expect(labelList(decodeBindings('{"crouch":["Space"],"telemark":["Space"]}'), 'telemark')).toBe(
      '—',
    );
  });

  it('summarizes only customized actions for the chip', () => {
    const m = clone();
    m.mute = ['KeyN'];
    expect(customActions(m)).toEqual(['mute']);
    expect(customSummary(m)).toEqual([`mute sound N`]);
  });

  it('isBindAction guards external strings', () => {
    expect(isBindAction('crouch')).toBe(true);
    expect(isBindAction('gravity')).toBe(false);
  });
});
