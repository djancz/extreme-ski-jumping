import { useState, type ReactNode } from 'react';
import {
  athleteById,
  ATHLETES_MEN,
  ATHLETES_WOMEN,
  HAIR_COLORS,
  HAIR_STYLES,
  HELMET_PATTERNS,
  isKitNation,
  JUMPER_NATIONS,
  JUMPER_SKINS,
  kitColors,
  SIZE_MAX,
  SIZE_MIN,
  SKI_PATTERNS,
  SUIT_PATTERNS,
  type JumperLook,
} from '@esj/athletes';
import { ABILITY_KEYS, ABILITY_MAX, type Abilities } from '@esj/sim';
import type { GameEngine } from '../game/engine.ts';
import { JUMPER_NAME_MAX, shownName, type AthleteNames, type MyJumper } from '../game/my-jumper.ts';
import { msg, t } from '../i18n.ts';

/** Menu section where the player dresses their jumper; the scene shows them turning. */
const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

const PATTERN_LABELS: Record<string, string> = {
  plain: msg('plain'),
  sides: msg('side stripes'),
  yoke: msg('contrast shoulders'),
  split: msg('contrast legs'),
  hoops: msg('hoops'),
  slash: msg('contrast sleeves'),
  stripe: msg('centre stripe'),
  crown: msg('contrast top'),
  halves: msg('two halves'),
  tips: msg('contrast tips'),
  bands: msg('bands'),
};

const HAIR_LABELS: Record<string, string> = {
  none: msg('no hair showing'),
  short: msg('short hair'),
  long: msg('long hair'),
  braid: msg('braid'),
};

export const NATION_NAMES: Record<string, string> = {
  AUT: msg('Austria'),
  BUL: msg('Bulgaria'),
  CAN: msg('Canada'),
  CHN: msg('China'),
  CZE: msg('Czechia'),
  DEN: msg('Denmark'),
  EST: msg('Estonia'),
  FIN: msg('Finland'),
  FRA: msg('France'),
  GER: msg('Germany'),
  ISL: msg('Iceland'),
  ITA: msg('Italy'),
  JPN: msg('Japan'),
  KAZ: msg('Kazakhstan'),
  NOR: msg('Norway'),
  POL: msg('Poland'),
  ROU: msg('Romania'),
  SLO: msg('Slovenia'),
  SUI: msg('Switzerland'),
  SVK: msg('Slovakia'),
  SWE: msg('Sweden'),
  TUR: msg('Türkiye'),
  UKR: msg('Ukraine'),
  USA: msg('United States'),
};

function Colors({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="je-row">
      <span>{label}</span>
      <span className="je-inputs">{children}</span>
    </div>
  );
}

export const TRAIT_NAMES: Record<keyof Abilities, string> = {
  push: msg('Takeoff|trait'),
  glide: msg('Flight|trait'),
  balance: msg('Stability|trait'),
  landing: msg('Landing|trait'),
};

/** −2…+2 as five steps, the middle one marked. */
function TraitBar({ value }: { value: number }) {
  return (
    <span className="trait-bar" aria-hidden="true">
      {[-2, -1, 0, 1, 2].map((step) => (
        <i
          key={step}
          className={
            step === 0
              ? 'tb-mid'
              : step < 0 && value <= step
                ? 'tb-low'
                : step > 0 && value >= step
                  ? 'tb-high'
                  : undefined
          }
        />
      ))}
    </span>
  );
}

const signed = (v: number): string => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

function Traits({ traits }: { traits: Abilities }) {
  return (
    <div className="je-traits" data-testid="je-traits">
      {ABILITY_KEYS.map((k) => (
        <div className="je-row" key={k}>
          <span>{t(TRAIT_NAMES[k])}</span>
          <span className="je-inputs">
            <TraitBar value={traits[k]} />
            <b className="trait-num">{signed(traits[k])}</b>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Points move between the traits; a change only counts once they add up to zero. */
function TraitEditor({ engine, traits }: { engine: GameEngine; traits: Abilities }) {
  const [draft, setDraft] = useState(traits);
  const left = -ABILITY_KEYS.reduce((sum, k) => sum + draft[k], 0);
  const change = (k: keyof Abilities, by: number): void => {
    const next = { ...draft, [k]: draft[k] + by };
    setDraft(next);
    if (ABILITY_KEYS.every((q) => Math.abs(next[q]) <= ABILITY_MAX))
      if (ABILITY_KEYS.reduce((sum, q) => sum + next[q], 0) === 0)
        engine.setJumper({ traits: next });
  };
  return (
    <div className="je-traits" data-testid="je-traits">
      {ABILITY_KEYS.map((k) => (
        <div className="je-row" key={k}>
          <span>{t(TRAIT_NAMES[k])}</span>
          <span className="je-inputs">
            <button
              type="button"
              className="trait-step"
              data-testid={`je-${k}-less`}
              aria-label={t('{trait}: one less', { trait: t(TRAIT_NAMES[k]) })}
              disabled={draft[k] <= -ABILITY_MAX}
              onClick={() => change(k, -1)}
            >
              −
            </button>
            <TraitBar value={draft[k]} />
            <button
              type="button"
              className="trait-step"
              data-testid={`je-${k}-more`}
              aria-label={t('{trait}: one more', { trait: t(TRAIT_NAMES[k]) })}
              disabled={draft[k] >= ABILITY_MAX}
              onClick={() => change(k, 1)}
            >
              +
            </button>
            <b className="trait-num">{signed(draft[k])}</b>
          </span>
        </div>
      ))}
      <p className={left === 0 ? 'dim' : 'label-deviation'} role="status" data-testid="je-left">
        {left === 0
          ? t('Every strength is paid for elsewhere: the sum stays zero.')
          : left > 0
            ? t('Give out {n} more points', { n: left })
            : t('Take back {n} points', { n: -left })}
      </p>
    </div>
  );
}

/** Names the player gave to athletes, as a file for friends. */
function NamesFile({ engine, names }: { engine: GameEngine; names: AthleteNames }) {
  const [note, setNote] = useState<string | null>(null);
  const count = Object.keys(names).length;
  const save = (): void => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([engine.namesJson()], { type: 'application/json' }));
    a.download = 'esj-names.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="je-names">
      <div className="je-buttons">
        <button type="button" className="btn" disabled={count === 0} onClick={save}>
          {t('Save names')}
        </button>
        <label className="btn je-file">
          {t('Load names')}
          <input
            type="file"
            accept=".json,application/json"
            data-testid="je-names-file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void file
                ?.text()
                .then((json) =>
                  setNote(engine.loadNames(json) ? t('Names loaded') : t('Not a file with names')),
                );
            }}
          />
        </label>
        <button
          type="button"
          className="btn"
          disabled={count === 0}
          onClick={() => engine.resetNames()}
        >
          {t('Original names')}
        </button>
      </div>
      {note && (
        <p className="dim" role="status">
          {note}
        </p>
      )}
    </div>
  );
}

export function JumperEditor({
  engine,
  jumper,
  names,
  traitsOff,
  settled,
  open,
  disabled,
}: {
  engine: GameEngine;
  jumper: MyJumper;
  names: AthleteNames;
  /** Abilities do not count right now: a room on equal terms, or the sandbox. */
  traitsOff: boolean;
  /** A season has begun with this jumper: nobody else can finish it. */
  settled: boolean;
  open: boolean;
  disabled: boolean;
}) {
  const l = jumper.look;
  const athlete = jumper.pick ? athleteById(jumper.pick) : null;
  const title = athlete ? shownName(athlete, names) : jumper.name;
  const set = (patch: Partial<JumperLook>): void => engine.setJumper({ look: { ...l, ...patch } });
  const color = (key: keyof JumperLook, label: string) => (
    <input
      type="color"
      aria-label={label}
      title={label}
      data-testid={`je-${key}`}
      value={hex(l[key] as number)}
      onChange={(e) => set({ [key]: Number.parseInt(e.target.value.slice(1), 16) })}
    />
  );
  const pattern = (
    key: 'pattern' | 'helmetPattern' | 'skiPattern',
    list: readonly string[],
    label: string,
  ) => (
    <select
      aria-label={label}
      data-testid={`je-${key}`}
      value={l[key]}
      onChange={(e) => set({ [key]: e.target.value } as Partial<JumperLook>)}
    >
      {list.map((p) => (
        <option key={p} value={p}>
          {t(PATTERN_LABELS[p]!)}
        </option>
      ))}
    </select>
  );
  const swatches = (key: 'skin' | 'hairColor', list: readonly number[], label: string) => (
    <span className="je-swatches" role="group" aria-label={label}>
      {list.map((c, i) => (
        <button
          key={c}
          type="button"
          className={l[key] === i ? 'je-on' : undefined}
          style={{ background: hex(c) }}
          aria-label={`${label} ${i + 1}`}
          aria-pressed={l[key] === i}
          data-testid={`je-${key}-${i}`}
          onClick={() => set({ [key]: i })}
        />
      ))}
    </span>
  );
  const nations = [...JUMPER_NATIONS].sort((a, b) =>
    t(NATION_NAMES[a]!).localeCompare(t(NATION_NAMES[b]!)),
  );
  return (
    <details className="gfx-adv je" data-testid="hud-jumper" open={open}>
      <summary
        data-testid="hud-jumper-toggle"
        aria-disabled={disabled}
        onClick={(e) => {
          e.preventDefault(); // the engine decides: the preview needs a parked jumper
          if (!disabled) engine.setJumperPreview(!open);
        }}
      >
        {t('My jumper')}
        {title && <span className="gfx-custom">{title}</span>}
      </summary>
      {open && (
        <>
          <label>
            {t('Jump as')}
            <select
              data-testid="je-pick"
              disabled={settled}
              title={settled ? t('A season is finished by the jumper who began it') : undefined}
              value={jumper.pick ?? ''}
              onChange={(e) => engine.setJumper({ pick: e.target.value || null })}
            >
              <option value="">{t('a jumper of my own')}</option>
              {(
                [
                  [t('Men|field'), ATHLETES_MEN],
                  [t('Women|field'), ATHLETES_WOMEN],
                ] as const
              ).map(([label, list]) => (
                <optgroup key={label} label={label}>
                  {list.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.rank}. {shownName(a, names)} ({a.nation})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {athlete ? (
            <>
              <label>
                {t('Name')}
                <input
                  type="text"
                  data-testid="je-rename"
                  maxLength={JUMPER_NAME_MAX}
                  placeholder={athlete.name}
                  value={names[athlete.id] ?? ''}
                  onChange={(e) => engine.renameAthlete(athlete.id, e.target.value)}
                />
              </label>
              <p className="dim">
                {t(NATION_NAMES[athlete.nation]!)} ·{' '}
                {t('No. {n} of the World Cup', { n: athlete.rank })}
              </p>
              <Traits traits={athlete.traits} />
              <NamesFile engine={engine} names={names} />
              <p className="dim">
                {t(
                  'These athletes are not real people and their names are altered. You can write your own names; they stay in this browser until you save them to a file.',
                )}
              </p>
            </>
          ) : (
            <>
              <label>
                {t('Name')}
                <input
                  type="text"
                  data-testid="je-name"
                  maxLength={JUMPER_NAME_MAX}
                  placeholder={t('your name')}
                  value={jumper.name}
                  onChange={(e) => engine.setJumper({ name: e.target.value })}
                />
              </label>
              <label>
                {t('Country')}
                <select
                  data-testid="je-nation"
                  value={jumper.nation}
                  onChange={(e) => engine.setJumper({ nation: e.target.value })}
                >
                  <option value="">—</option>
                  {nations.map((n) => (
                    <option key={n} value={n}>
                      {t(NATION_NAMES[n]!)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="je-buttons">
                <button
                  type="button"
                  className="btn"
                  data-testid="je-kit"
                  disabled={!isKitNation(jumper.nation)}
                  onClick={() => {
                    if (isKitNation(jumper.nation)) set(kitColors(jumper.nation));
                  }}
                >
                  {t('Team colours')}
                </button>
                <button
                  type="button"
                  className="btn"
                  data-testid="je-random"
                  onClick={() => engine.randomJumperLook()}
                >
                  {t('Surprise me')}
                </button>
                <button
                  type="button"
                  className="btn"
                  data-testid="je-reset"
                  onClick={() => engine.resetJumperLook()}
                >
                  {t('Original')}
                </button>
              </div>
              <Colors label={t('Suit')}>
                {color('suit', t('suit colour'))}
                {color('suit2', t('second suit colour'))}
                {pattern('pattern', SUIT_PATTERNS, t('suit pattern'))}
              </Colors>
              <Colors label={t('Helmet')}>
                {color('helmet', t('helmet colour'))}
                {color('helmet2', t('second helmet colour'))}
                {pattern('helmetPattern', HELMET_PATTERNS, t('helmet pattern'))}
              </Colors>
              <Colors label={t('Skis')}>
                {color('skis', t('ski colour'))}
                {color('skis2', t('second ski colour'))}
                {pattern('skiPattern', SKI_PATTERNS, t('ski pattern'))}
              </Colors>
              <Colors label={t('Goggles, gloves, boots')}>
                {color('lens', t('goggle lens'))}
                {color('gloves', t('gloves'))}
                {color('boots', t('boots'))}
              </Colors>
              <Colors label={t('Skin')}>{swatches('skin', JUMPER_SKINS, t('skin tone'))}</Colors>
              <Colors label={t('Hair')}>
                <select
                  aria-label={t('hair style')}
                  data-testid="je-hair"
                  value={l.hair}
                  onChange={(e) => set({ hair: e.target.value } as Partial<JumperLook>)}
                >
                  {HAIR_STYLES.map((h) => (
                    <option key={h} value={h}>
                      {t(HAIR_LABELS[h]!)}
                    </option>
                  ))}
                </select>
                {l.hair !== 'none' && swatches('hairColor', HAIR_COLORS, t('hair colour'))}
              </Colors>
              <label>
                {t('Height')}
                <input
                  type="range"
                  data-testid="je-size"
                  min={SIZE_MIN}
                  max={SIZE_MAX}
                  step={0.005}
                  value={l.size}
                  onChange={(e) => set({ size: Number(e.target.value) })}
                />
              </label>
              <label>
                {t('Races with')}
                <select
                  data-testid="je-women"
                  disabled={settled}
                  value={jumper.women ? 'w' : 'm'}
                  onChange={(e) => engine.setJumper({ women: e.target.value === 'w' })}
                >
                  <option value="m">{t('men')}</option>
                  <option value="w">{t('women')}</option>
                </select>
              </label>
              <TraitEditor engine={engine} traits={jumper.traits} />
            </>
          )}
          {traitsOff && (
            <p className="label-deviation" data-testid="je-traits-off">
              {t('Abilities do not count here: everybody flies on equal terms.')}
            </p>
          )}
        </>
      )}
    </details>
  );
}
