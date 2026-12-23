# ADR-0018 — Interface language: English in the code, a Czech dictionary beside it

- Status: accepted (2026-12-23)

## Context

The game spoke only English. About 480 sentences live in the HUD, in the engine's messages
and in the pure game modules, many of them with numbers and key names inside, and many
covered by tests that read them.

## Decision

1. **The English sentence is the key.** `t('Press {key} to go', { key })` stays readable in place,
   English output is unchanged, and existing tests keep reading what the player reads.
2. **One dictionary file**, `apps/web/src/i18n-cs.ts`. Plural entries are `[1, 2–4, 0 or 5+]`,
   `off|shadows` separates two Czech words for one English word, `fx()` writes decimal commas.
3. **No library.** Two languages and one plural rule need about 60 lines.
4. **Packages stay without a language.** `@esj/sim` and `@esj/hills` keep English labels and
   taglines; the web client translates them where it shows them.
5. **First start:** the saved choice, else Czech for a Czech or Slovak browser, else English.

`i18n.test.ts` scans the source: a sentence without Czech, a Czech entry nobody uses, or a lost
placeholder fails `pnpm test`.

## Consequences

- Rewording an English sentence means rewording its key; the test points at it.
- Text only counts as covered when it goes through `t()` or `msg()`. A bare JSX sentence is not
  noticed by the test.
- Messages already on screen or saved (a drill verdict, the career note) keep the language they were
  written in. The reason a multiplayer server adds to a refusal is English.
- Hill and athlete names, file names and the lettering in the 3D scene are not translated.
- A third language is a second dictionary plus its plural rule.
