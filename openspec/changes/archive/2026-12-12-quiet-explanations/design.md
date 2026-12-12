# Design

## Context

The page's text uses six classes (`body`, `.muted`, `.hint`, `.caution`, `.notice.info`,
`.notice.fault`), but only the fault notice looks different from the rest. The views
(`wizard-view.ts`, `settings-view.ts`, `overview-view.ts`, …) replace the whole tree through
`innerHTML` on every state change. Disclosures that must stay open (`restore-details`,
`settings-details`, `other-model-details`, the overview chips) therefore keep their open state in
the view and write `open` back when they render. The theme is stored in `localStorage`
(`awf-theme`) and applied before the first paint by an inline script in `<head>`.
`tests/theme.test.ts` checks that the script and `theme.ts` agree.

The colour roles are fixed by the `appearance` spec. Amber (`--lamp-active`, `#e09a0b` light /
`#f2b230` dark) passes the 3:1 floor as a lamp because the lamp has a dark bezel. As a frame line
on the light housing it reaches only 1.87:1.

## Goals / Non-Goals

**Goals:**
- One helper that every view uses for `[?]`, so all of them look and behave the same and keep
  their state across re-renders.
- Explanations open or closed from the first paint according to the remembered switch, with no
  flash, including the static intros in `index.html`.
- A caution frame that meets the contrast floors in both themes.

**Non-Goals:**
- No tooltip or hover behaviour. Nothing opens on hover.
- No change to how faults look or what they say.
- No `[?]` in the embeddable widget or on `hardware.html`.

## Decisions

### D1 Disclosure: a button plus a region, not `<details>`

A `[?]` is a `<button class="help-key" aria-expanded aria-controls>` that sits at the end of the
line or label it explains. Its text is a separate `<div class="explain" id>` placed after that
line. The help key in a heading sits inside the `<h2>`/`<h3>`, as in the WAI-ARIA disclosure
pattern. The button's accessible name is "about <label>" ("about Ramp style"), and its visible
glyph is `?` drawn as a small square key in the existing key style.

*Alternative:* `<details>`/`<summary>`, as the page already uses for its larger disclosures. It was
rejected because the trigger and the text sit in different places: the trigger is inline in a
heading or table header, and the text is a block below it. A `<summary>` cannot sit inside a
heading or a sentence. Splitting the two needs a button.

*Alternative:* a floating popover (the `popover` attribute with anchor positioning). It was
rejected because it covers what's next to it, it is awkward on touch, and it makes copying the
udev rule harder.

*Addition:* a short explanation (at most 160 characters as plain text, `TIP_MAX`) is also the
key's native `title` tooltip, for a quick look on hover without a click. The button stays the
only way to open it in place, so keyboard, touch and the switch work unchanged. Longer texts
(section intros, the Connect and Flash reasons) get no tooltip: a long tooltip covers the
page and cannot be copied from.

### D2 Visibility from CSS, state from one set

Whether a region is visible is decided in CSS:

```
.explain                                 { display: none }
:root[data-explain="on"] .explain        { display: block }
.explain.is-open                         { display: block }
:root[data-explain="on"] .explain.is-closed { display: none }
```

A module `src/ui/explain.ts` owns:
- `EXPLAIN_KEY = 'awf-explain'`, `readExplain`/`writeExplain`/`applyExplain`, the same shape as
  `theme.ts`. `applyExplain` sets `data-explain` on `<html>`.
- A page-wide `Map<key, 'open' | 'closed'>` of per-item overrides, keyed by a stable
  `data-help` key (for example `setting:ramp_style`, `section:backups`, `flash:why`).
- `help(key, label, content)` and `helpKey(key, label)` / `helpText(key, content)`. They render
  the button and region with `is-open`/`is-closed` and `aria-expanded` set from the map and the
  switch, so a re-render keeps what the user opened.
- One delegated `click` listener on `document` for `.help-key`. It flips the override, updates
  the classes and `aria-expanded` in place, and needs no re-render.

Turning the switch on or off clears every override, so "show all" really shows all. Overrides
are not stored. They last for the page view.

The inline `<head>` script grows by one statement that sets `data-explain` from
`awf-explain`. The static intros in `index.html` and the JS-rendered regions then follow the
same rule from the first paint. `tests/theme.test.ts` (or a sibling test) checks that the script
and the module agree.

*Alternative:* keep visibility only in JS (`hidden` set at render). It was rejected because the
static section intros in `index.html` would flash before `main.ts` runs, and every view would need
to subscribe to the switch.

### D3 The switch sits beside the theme control

The masthead gets a second small control, "explanations: off / on", in the same
positioned-key style as the theme control and labelled the same way for assistive technology.
Its default is **off**, so a first-time visitor sees the short page and every `[?]` closed. If
storage is blocked, it falls back to off and still works for the page view.

*Alternative:* default on for first visits. It was rejected because the point of the change is
the short page, and the switch is in the masthead where a first-time visitor sees it.

### D4 Caution frame and the `--caution-line` value

`.notice.caution` mirrors `.notice.fault`: a full 2px frame, a lamp (`.lamp.active`) and the word
"caution" set before the text. The word and the text stay in housing ink, because amber text on
the light housing would miss 4.5:1. A new token carries the frame line:

```
--caution-line: light-dark(#8a5a00, #f2b230);   /* 4.64:1 on light housing, 7.8:1 on dark */
```

This is the same colour role (amber) with a darker value where the shared value misses the floor,
which the contrast requirement already allows. The `experimental` tag stays an outlined tag
inside the frame.

Caution frames are not scrolled into view and not announced as alerts. They are standing
conditions of the current step, not events. Only faults keep that behaviour.

### D5 Settings rows

A settings row's header becomes `label [?] ☆` on one line. Its region holds the help sentence only.
The firmware name (`ramp_style`, for a matrix column `ramp_floors[…]`) is the label's `title`
tooltip: it is reference for people who read the source, not an explanation, and the write
confirmation still lists it. An item whose help only repeats its label (the ramp caption, floor,
ceiling) gets no `[?]`; matrix headings do not repeat their group ("Per ramp" under "Ramps").
A field without semantics has no readable label. Its Anduril name stays the visible label, and it
gets no `[?]` unless there is help text. Matrix column definitions (today's `.matrix-notes`
list) move into a `[?]` on each column header, and the caption's help moves into a `[?]` on the
caption. The per-ramp text lines under the ramp axis become visually hidden (`.visually-hidden`)
and stay for screen readers.

### D6 Sorting the existing text

| Text | Tier |
|---|---|
| Connect: "Remove the battery … place the adapter on the pads", "Which adapter do I need?" | instruction (shortened) |
| Connect: UPDI/ISP adapter sentence, USBasp scope, udev rule | explanation |
| Flash: "Settings are reset to the firmware's defaults." | caution |
| Flash: chip erase, why settings aren't restored, fuses unchanged | explanation |
| `.caution` paragraphs in `wizard-view.ts` and `settings-view.ts` | caution |
| Editor intro, ramp axis "levels, not brightness" sentence, caption help, column notes, setting help | explanation |
| "Change a value to write it.", "was 7", "other bits … kept", blockers | status (unchanged) |
| Issue-report aside "(opens GitHub's issue form …)" | explanation |
| Section intros (favourites, backups, catalog) | explanation, `[?]` in the `<h2>` |
| Overview: "This MCU has no serial number …" | explanation |
| Overview: "Connect this light to restore …", "Use “export all” to keep a copy." | instruction |
| Overview: "This browser may clear these backups …" | caution |

The table guides the wording pass. The exact sentences are settled in implementation.

## Risks / Trade-offs

- [Someone misses a reason they needed, for example why settings are not restored after a
  flash] → The consequence stays visible as a caution. Only the reason is folded away, and the
  switch opens everything.
- [About 40 `?` keys add visual noise] → They are small, ink-only and come at the end of the
  line. The keys stay visible whether the switch is on or off, so the layout doesn't move.
- [Amber now means two things: working and caution] → Caution frames sit in idle steps and
  working lamps appear during operations, so they rarely show together. The caution frame always
  carries the word "caution".
- [Stable `data-help` keys drift when settings or sections are renamed] → Keys are derived from
  field names and fixed section ids, not from label text. A lost key only means a `[?]` closes
  once.
- [Tests that look for help text or field names in the settings table] → Those assertions move to
  the regions' content, which is still in the DOM when closed.
