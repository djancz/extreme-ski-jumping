import { msg, t } from '../i18n.ts';

export const OUTCOME_TEXT: Record<string, string> = {
  telemark: msg('TELEMARK'),
  landed: msg('LANDED'),
  'jump-out': msg('JUMP-OUT'),
  fall: msg('FALL'),
  crash: msg('CRASH'),
};

/** Outcome as a plain word (lists and the theater title). */
export function outcomeWord(outcome: string): string {
  return t(OUTCOME_TEXT[outcome] ?? outcome).toLowerCase();
}
