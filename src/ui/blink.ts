import { html, type Raw } from './dom';

/**
 * The model number as Anduril's Version Check blinks it: each digit as that many
 * flashes, 0 as one short flash, hex letters a-f as 10-15 flashes.
 */
export function blinkCounts(modelNumber: string): number[] {
  return [...modelNumber.toLowerCase()].map((ch) => {
    if (ch >= '0' && ch <= '9') return Number(ch);
    const i = 'abcdef'.indexOf(ch);
    return i >= 0 ? 10 + i : 0;
  });
}

export function blinkReadout(modelNumber: string): Raw {
  const digits = [...modelNumber];
  const counts = blinkCounts(modelNumber);
  return html`<span class="blink" role="img" aria-label="Version Check blinks for ${modelNumber}">${digits.map((d, i) =>
    html`<span class="blink-digit"><span class="blink-char">${d}</span><span class="blink-dots" aria-hidden="true">${
      counts[i] === 0 ? html`<i class="dot zero"></i>` : Array.from({ length: counts[i] }, () => html`<i class="dot"></i>`)
    }</span></span>`)}</span>`;
}
