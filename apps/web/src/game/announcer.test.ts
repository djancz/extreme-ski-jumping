import { afterEach, describe, expect, it } from 'vitest';
import { setLang } from '../i18n.ts';
import { chooseVoice, resultCall, spokenName, startCall } from './announcer.ts';

afterEach(() => setLang('en', false));

describe('the voice', () => {
  const voices = [
    { lang: 'en-US', localService: true },
    { lang: 'cs-CZ', localService: false },
    { lang: 'en-GB', localService: true, default: true },
    { lang: 'de-DE', localService: true },
  ];
  it('is one of the computer itself, never one that asks a server', () => {
    expect(chooseVoice(voices, 'cs')).toBeNull();
    expect(chooseVoice([...voices, { lang: 'cs_CZ', localService: true }], 'cs')).not.toBeNull();
    expect(chooseVoice(voices, 'en')).toBe(voices[2]);
    expect(chooseVoice([], 'en')).toBeNull();
  });
});

describe('what is called out', () => {
  it('leaves initials to the board', () => {
    expect(spokenName('R. Koudela')).toBe('Koudela');
    expect(spokenName('Jan Novák')).toBe('Jan Novák');
    expect(spokenName('Ř. ')).toBe('Ř.');
  });

  it('calls the jumper by number, name and country', () => {
    expect(startCall({ name: 'R. Koudela', nation: 'CZE', bib: 27 })).toBe(
      'Number 27, Koudela, Czechia.',
    );
    setLang('cs', false);
    expect(startCall({ name: 'R. Koudela', nation: 'CZE', bib: null })).toBe('Koudela, Česko.');
  });

  it('gives the distance, the points, and the place when it is worth saying', () => {
    setLang('cs', false);
    const jump = { distanceM: 132.5, points: 141.2, fell: false };
    expect(resultCall({ ...jump, rank: 1 })).toBe('132,5 metru. 141,2 bodu. To je vedení!');
    expect(resultCall({ ...jump, rank: 4 })).toContain('4. místo');
    expect(resultCall({ ...jump, distanceM: 128, rank: 40 })).toMatch(/^128 metrů\./);
    expect(resultCall({ ...jump, rank: 31 })).toBe('132,5 metru. 141,2 bodu.');
    expect(resultCall({ ...jump, rank: 1, fell: true })).not.toContain('vedení');
  });
});
