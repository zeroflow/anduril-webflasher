// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyExplain, EXPLAIN_KEY, helpId, helpKey, helpText, isOpen, listenForHelpKeys, mountExplainControl,
  parseExplain, readExplain, resetExplainForTests, toggleHelp, writeExplain,
} from '../src/ui/explain';

function memoryStore(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => { data[k] = v; },
  };
}

const throwing = {
  getItem: () => { throw new Error('SecurityError'); },
  setItem: () => { throw new Error('QuotaExceededError'); },
};

beforeEach(() => {
  resetExplainForTests();
  document.documentElement.removeAttribute('data-explain');
  document.body.innerHTML = '';
});
afterEach(() => resetExplainForTests());

describe('explanations switch: storage', () => {
  it('reads stored on and off', () => {
    expect(readExplain(memoryStore({ [EXPLAIN_KEY]: 'on' }))).toBe('on');
    expect(readExplain(memoryStore({ [EXPLAIN_KEY]: 'off' }))).toBe('off');
  });

  it('falls back to off for junk, nothing stored and no storage', () => {
    expect(readExplain(memoryStore({ [EXPLAIN_KEY]: 'yes' }))).toBe('off');
    expect(readExplain(memoryStore())).toBe('off');
    expect(readExplain(null)).toBe('off');
    expect(parseExplain(undefined)).toBe('off');
  });

  it('round-trips through storage', () => {
    const s = memoryStore();
    expect(writeExplain('on', s)).toBe(true);
    expect(s.data[EXPLAIN_KEY]).toBe('on');
    expect(readExplain(s)).toBe('on');
  });

  it('survives blocked storage on read and write', () => {
    expect(readExplain(throwing)).toBe('off');
    expect(writeExplain('on', throwing)).toBe(false);
    expect(writeExplain('on', null)).toBe(false);
  });

  it('sets data-explain on the root', () => {
    const root = { dataset: {} as Record<string, string | undefined> };
    applyExplain('on', root);
    expect(root.dataset.explain).toBe('on');
  });
});

const keyOf = (m: string) => new DOMParser().parseFromString(m, 'text/html').body.firstElementChild as HTMLElement;

describe('[?] markup', () => {
  it('names the key "about <label>" and ties it to its region', () => {
    const k = keyOf(helpKey('setting:ramp_style', 'Ramp style').html);
    expect(k.tagName).toBe('BUTTON');
    expect(k.getAttribute('type')).toBe('button');
    expect(k.className).toBe('help-key');
    expect(k.getAttribute('aria-label')).toBe('about Ramp style');
    expect(k.getAttribute('aria-controls')).toBe(helpId('setting:ramp_style'));
    expect(k.textContent).toBe('?');
    const r = keyOf(helpText('setting:ramp_style', 'How the ramp works.').html);
    expect(r.id).toBe(helpId('setting:ramp_style'));
    expect(r.className).toBe('explain');
  });

  it('gives distinct ids to keys that differ only in punctuation', () => {
    expect(helpId('matrix:ramp[0]')).not.toBe(helpId('matrix:ramp_0_'));
    expect(helpId('a:b')).toMatch(/^[A-Za-z][A-Za-z0-9_-]*$/);
  });

  it('is closed with the switch off and open with it on, without a class of its own', () => {
    expect(keyOf(helpKey('k', 'x').html).getAttribute('aria-expanded')).toBe('false');
    applyExplain('on');
    expect(keyOf(helpKey('k', 'x').html).getAttribute('aria-expanded')).toBe('true');
    expect(keyOf(helpText('k', 'x').html).className).toBe('explain');
  });

  it('follows an override: opened with the switch off, closed with it on', () => {
    toggleHelp('k');
    expect(keyOf(helpKey('k', 'x').html).getAttribute('aria-expanded')).toBe('true');
    expect(keyOf(helpText('k', 'x').html).className).toBe('explain is-open');
    resetExplainForTests();
    applyExplain('on');
    toggleHelp('k');
    expect(keyOf(helpKey('k', 'x').html).getAttribute('aria-expanded')).toBe('false');
    expect(keyOf(helpText('k', 'x').html).className).toBe('explain is-closed');
  });
});

describe('[?] keys on the page', () => {
  const render = () => {
    document.body.innerHTML = `<div id="view">${helpKey('a', 'A').html}${helpText('a', 'about a').html}${helpKey('b', 'B').html}${helpText('b', 'about b').html}</div>`;
  };
  const key = (k: string) => document.querySelector<HTMLButtonElement>(`.help-key[data-help="${k}"]`)!;
  const region = (k: string) => document.getElementById(helpId(k))!;

  it('a click opens a closed item in place', () => {
    listenForHelpKeys(document);
    render();
    key('a').click();
    expect(key('a').getAttribute('aria-expanded')).toBe('true');
    expect(region('a').classList.contains('is-open')).toBe(true);
    expect(key('b').getAttribute('aria-expanded')).toBe('false');
  });

  it('with the switch on, a click closes only that item', () => {
    listenForHelpKeys(document);
    applyExplain('on');
    render();
    key('a').click();
    expect(region('a').className).toBe('explain is-closed');
    expect(region('b').className).toBe('explain');
    expect(isOpen('b')).toBe(true);
  });

  it('a re-render keeps what was opened', () => {
    listenForHelpKeys(document);
    render();
    key('b').click();
    render();
    expect(key('b').getAttribute('aria-expanded')).toBe('true');
    expect(region('b').className).toBe('explain is-open');
    expect(key('a').getAttribute('aria-expanded')).toBe('false');
  });
});

describe('explanations control', () => {
  it('is a labelled fieldset of keyboard-operable radios, off on a first visit', () => {
    const el = document.createElement('div');
    document.body.append(el);
    mountExplainControl(el, memoryStore());
    const fs = el.querySelector('fieldset')!;
    expect(fs.querySelector('legend')!.textContent).toBe('explanations');
    const radios = [...fs.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map((r) => r.value)).toEqual(['off', 'on']);
    expect(radios.every((r) => r.name === 'explain' && r.tabIndex >= 0 && !r.disabled)).toBe(true);
    expect(radios[0].checked).toBe(true);
    expect(document.documentElement.dataset.explain).toBe('off');
  });

  it('switching on applies and stores it, and clears every override', () => {
    const el = document.createElement('div');
    const view = document.createElement('div');
    document.body.append(el, view);
    const store = memoryStore();
    mountExplainControl(el, store);
    view.innerHTML = `${helpKey('a', 'A').html}${helpText('a', 'x').html}${helpKey('b', 'B').html}${helpText('b', 'y').html}`;
    // b opened and closed again with the switch off; a opened
    view.querySelector<HTMLButtonElement>('[data-help="a"]')!.click();
    const on = el.querySelector<HTMLInputElement>('input[value="on"]')!;
    on.checked = true;
    on.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.documentElement.dataset.explain).toBe('on');
    expect(store.data[EXPLAIN_KEY]).toBe('on');
    expect(document.getElementById(helpId('a'))!.className).toBe('explain');
    for (const k of view.querySelectorAll('.help-key')) expect(k.getAttribute('aria-expanded')).toBe('true');
    // closing one, then off and on again, shows it again
    view.querySelector<HTMLButtonElement>('[data-help="b"]')!.click();
    expect(isOpen('b')).toBe(false);
    const off = el.querySelector<HTMLInputElement>('input[value="off"]')!;
    off.checked = true;
    off.dispatchEvent(new Event('change', { bubbles: true }));
    on.checked = true;
    on.dispatchEvent(new Event('change', { bubbles: true }));
    expect(isOpen('b')).toBe(true);
  });

  it('still switches when storage is blocked', () => {
    const el = document.createElement('div');
    document.body.append(el);
    mountExplainControl(el, throwing);
    const on = el.querySelector<HTMLInputElement>('input[value="on"]')!;
    on.checked = true;
    on.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.documentElement.dataset.explain).toBe('on');
  });
});

describe('tooltips of short explanations', () => {
  it('a short explanation is the key\'s tooltip, a long one is not', async () => {
    const { TIP_MAX } = await import('../src/ui/explain');
    const short = keyOf(helpKey('s', 'Ramp style', 'Whether holding the button ramps smoothly or in steps. firmware name: ramp_style').html);
    expect(short.getAttribute('title')).toBe('Whether holding the button ramps smoothly or in steps. firmware name: ramp_style');
    expect(short.getAttribute('aria-label')).toBe('about Ramp style');
    expect(keyOf(helpKey('l', 'x', 'a'.repeat(TIP_MAX + 1)).html).hasAttribute('title')).toBe(false);
    expect(keyOf(helpKey('n', 'x').html).hasAttribute('title')).toBe(false);
  });
});
