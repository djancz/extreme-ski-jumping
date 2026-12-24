# ADR-0023: Playing by touch

- Status: accepted; replaces the desktop-only stance taken after M43 (option A)
- Date: 2026-12-24

## Context

The audit of M43 found the jump itself keyboard-only on phones and tablets, controls stranded off
screen, and nothing to press after a landing. Since then the flight has one analogue axis (balance,
ADR-0017), which a finger can hold as well as the stick of a controller does (Phase 15).

## Decision

- **A finger is a stick.** Wherever it comes down is zero, a fifth of the screen height is a full lean,
  up leans back. Past the full lean the zero follows the finger, so turning back answers at once. The
  simulation sees the same weight shift as from a controller; nothing in it knows about touch.
- **A tap on the hill takes off, a big button takes off and lands.** The button stands under either thumb.
  Going from the bar always needs its own button, so that a stray touch starts nothing.
- **Tilting the phone is not offered**: less precise, behind a permission on iPhones, awkward on tablets.
- **Sideways to jump, either way for everything else.** A phone held upright is asked to turn; the
  green light waits meanwhile. Tablets have the room and jump either way round.
- **One thing at a time on small screens**: the menu, the boards and the record book are pages. The layout
  goes by the size of the screen, the size of the targets (44 px) by the kind of pointer.
- **The picture finds its own level.** Phones begin on low; after each jump the frame rate moves the
  level up or down, and a level that was too slow once is not tried again. Choosing a quality in the menu
  ends it.
- **An app on the home screen** by a web manifest, without a service worker: there is no offline promise.

## Consequences

- Hints speak of three kinds of hands (`Hand` in `game/touch.ts`): keys, a controller, fingers.
- Full screen, the wake lock, the share sheet and the home screen icon need https, some of them do not
  exist on iPhones. Without them the game plays the same.
- Emulated devices prove the wiring and the layout. Speed on a real phone, Safari and the feel under a
  thumb have to be tried by hand.
