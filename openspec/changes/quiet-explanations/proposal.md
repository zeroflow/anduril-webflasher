# Proposal

## Why

The page explains too much at once, and it explains everything in the same voice. The settings
editor is the clearest case: every one of its roughly thirty rows stacks a label, the firmware's
field name and a help sentence over a one-line value. Each matrix carries a bullet list of column
definitions, and the editor and ramp axis open with paragraphs on how to read them. Below the
"Update a light" frame each section opens with a grey paragraph. A warning ("experimental … keep
your backup", "no settings saved yet, writing saves all of them") is just bold body text, so it
looks no different from emphasis. Only faults stand out, because only they have a colour. Readers
who already know Anduril have to read past the explanations, and readers who need the warnings
can miss them.

## What Changes

- Sort the page's text into four tiers and give each its own look:
  - **instruction:** what to do now. Plain ink, always visible.
  - **caution:** a consequence or risk to know before acting. A new caution frame with an amber
    lamp and the word "caution".
  - **explanation:** why something happens and how it works. Moved behind a `[?]` disclosure.
  - **status:** what the page is doing or holds. Small grey text, as today.
- Rule for sorting: what will happen stays visible; why it happens moves behind `[?]`.
  Irreversible consequences, "experimental" notices and steps needed before acting are never
  hidden.
- Add a `[?]` disclosure that opens in place below the label it belongs to. Use it for section
  intros, the Connect step's adapter details (udev rule), the Flash step's reasons, the
  settings editor's intro, the ramp axis, matrix captions and column definitions, each
  setting's help, the issue-report aside and the overview's explanations.
- Move each setting's Anduril field name (for example `ramp_style`) into that setting's `[?]`,
  so a setting row is one line tall.
- Add a page-wide "explanations" switch next to the theme control that opens or closes every
  `[?]` at once. The browser remembers it, as it does the theme.
- Allow amber to mean "caution" as well as "active / working". The other colour meanings are
  unchanged and no new colour is added.
- Turn today's `.caution` paragraphs (experimental MCU, experimental settings write, match by
  default values, settings never saved, empty flash, no hex in release, firmware not identified,
  different model confirmed) into caution frames.
- Rewrite the wizard and section prose to follow the rule: short visible sentences, reasons in
  `[?]`.
- Show a short explanation (one setting's help and name, a column, the ramp axis) also as the
  `[?]` key's native tooltip, so a quick look needs no click. Longer ones only open in place.
- Drop counts that repeat what the page already says: the catalog's "N entries in <release>"
  line (kept for assistive technology only, as it announces search results) and the favourites
  editor's "(on N of M builds)" notes.
- Keep explanations to what is not obvious: drop help that repeats its label, move firmware names
  into the label's tooltip, give the aux LED tables distinct headings with the reason both exist,
  explain channel modes, and check every help text against the Anduril manual and source
  (tactical slots are 1H/2H/3H, "Turbo style", how to set values on the light).

## Capabilities

### New Capabilities
- `page-text`: how the page's text is sorted and shown: the four text tiers, the `[?]`
  disclosure, the remembered explanations switch, and the rule for what can never be hidden.

### Modified Capabilities
- `appearance`: amber may also mean caution; the caution frame joins the fault frame as a signal
  that has its own look.
- `favourite-settings`: options that only some builds have are offered without a build count.
- `eeprom-editing`: a setting's Anduril name and help text move behind its `[?]` instead of being
  shown next to its value; the ramp axis keeps its "levels" label and explains "not brightness"
  in its `[?]`.

## Impact

- `src/ui/styles.css`: caution frame, `[?]` key and disclosure styles, the switch.
- `src/ui/wizard-view.ts`, `src/ui/settings-view.ts`, `src/ui/overview-view.ts`,
  `src/ui/favourites-view.ts`, `src/ui/catalog-view.ts`, `index.html`: prose rewritten and
  split into visible text and `[?]` content.
- `src/ui/theme.ts`, or a sibling module: storing the explanations switch and applying it
  before the first paint, like the theme.
- `hardware.html` is out of scope. Its prose was reworked in `rework-readme`, it has no `[?]`,
  and so it gets no switch.
- Tests that assert on help text or field names in the settings table need updating.
- Out of scope: the embeddable widget (`<anduril-light>`), which has its own stylesheet and host
  styling, and new wording for faults.
