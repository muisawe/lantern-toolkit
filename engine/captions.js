// On-screen text: captions, the source tag, the end slate and the safe-area guide.
//
// Captions sit in the upper third, over the sky, so they never cover faces or
// the action on the ground.

import { el, W, H, SAFE, SAFE_CX } from './stage.js';

export const FONT = 'Nunito, "Arial Rounded MT Bold", "Helvetica Neue", sans-serif';
const INK = '#3B2A20';
const CREAM = '#FFF6E0';

// Words that should not be left hanging at the end of a caption line.
const WEAK = new Set(
  'the a an of to and in so that it was is on at for with from his her its but or as by'.split(' ')
);

// Break a line into cards of one or two short lines. A card ends at the end of
// a sentence so each card reads as one thought, and no line ends on a weak word.
export function splitCards(text, maxChars = 22) {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');

  const lines = [];
  let current = [];
  const flush = (end) => {
    if (current.length) lines.push({ words: current, end });
    current = [];
  };
  for (const word of words) {
    if ([...current, word].join(' ').length > maxChars && current.length) flush(false);
    current.push(word);
    if (/[.!?]["']?$/.test(word)) flush(true);
  }
  flush(true);

  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i];
    if (line.end || line.words.length < 2) continue;
    const last = line.words[line.words.length - 1].toLowerCase().replace(/[^a-z]/g, '');
    if (WEAK.has(last)) lines[i + 1].words.unshift(line.words.pop());
  }

  const cards = [];
  let card = [];
  for (const line of lines) {
    card.push(line.words.join(' '));
    if (card.length === 2 || line.end) {
      cards.push(card);
      card = [];
    }
  }
  if (card.length) cards.push(card);
  return cards;
}

export class Captions {
  constructor(stage, { y = 452, size = 56 } = {}) {
    this.g = el('g', { 'data-ui': 'captions' }, stage.ui);
    this.y = y;
    this.size = size;
    this.cards = [];
    this.s = { i: -1 };
    this._i = null;
    stage.track(this);
  }

  // Show `text` as captions between t0 and t1.
  add(tl, text, t0, t1) {
    const cards = splitCards(text);
    const weights = cards.map((lines) => lines.join(' ').length + 6);
    const total = weights.reduce((a, b) => a + b, 0);
    let t = t0;
    cards.forEach((lines, k) => {
      const g = el('g', { display: 'none' }, this.g);
      const lineHeight = this.size * 1.2;
      const top = this.y + (lines.length === 1 ? lineHeight / 2 : 0);
      lines.forEach((line, n) => {
        const text = el(
          'text',
          {
            x: SAFE_CX,
            y: top + n * lineHeight,
            'text-anchor': 'middle',
            'font-family': FONT,
            'font-weight': 800,
            'font-size': this.size,
            fill: CREAM,
            stroke: INK,
            'stroke-width': 12,
            'stroke-linejoin': 'round',
            'paint-order': 'stroke',
          },
          g
        );
        text.textContent = line;
      });
      tl.set(this.s, { i: this.cards.length }, t);
      this.cards.push(g);
      t += ((t1 - t0) * weights[k]) / total;
    });
    tl.set(this.s, { i: -1 }, t1 + 0.2);
  }

  apply() {
    const i = Math.round(this.s.i);
    if (i === this._i) return;
    this.cards.forEach((card, k) => card.setAttribute('display', k === i ? 'inline' : 'none'));
    this._i = i;
  }
}

// Small pill in the top-left of the safe area, e.g. "Qur'an 27:18–19".
export function sourceTag(stage, label) {
  const g = el('g', { 'data-ui': 'source' }, stage.ui);
  const width = label.length * 15.5 + 48;
  const x = SAFE.x0 + 14;
  const y = SAFE.y0 + 12;
  el('rect', { x, y, width, height: 54, rx: 27, fill: '#F7EBD3', 'fill-opacity': 0.94 }, g);
  const text = el(
    'text',
    { x: x + width / 2, y: y + 37, 'text-anchor': 'middle', 'font-family': FONT, 'font-weight': 800, 'font-size': 28, fill: '#4A3728' },
    g
  );
  text.textContent = label;
  const node = stage.node(g);
  node.s.o = 0;
  return node;
}

// Full-frame card with a few centred lines (end card, pilot notice).
export function slate(stage, lines, { fill = '#F7EBD3', color = '#4A3728' } = {}) {
  const g = el('g', { 'data-ui': 'slate' }, stage.ui);
  el('rect', { width: W, height: H, fill }, g);
  const cy = (SAFE.y0 + SAFE.y1) / 2;
  lines.forEach((line, n) => {
    const text = el(
      'text',
      {
        x: SAFE_CX,
        y: cy + (n - (lines.length - 1) / 2) * (line.size || 54) * 1.5,
        'text-anchor': 'middle',
        'font-family': FONT,
        'font-weight': 800,
        'font-size': line.size || 54,
        fill: line.color || color,
      },
      g
    );
    text.textContent = line.text;
  });
  const node = stage.node(g);
  node.s.o = 0;
  return node;
}

// Review overlay that shades everything outside the safe area. Never exported
// unless the page is opened with ?guide=1.
export function safeGuide(stage) {
  const g = el('g', { 'data-ui': 'guide', display: 'none', 'pointer-events': 'none' }, stage.ui);
  const shade = { fill: '#ff2d55', 'fill-opacity': 0.22 };
  el('rect', { x: 0, y: 0, width: W, height: SAFE.y0, ...shade }, g);
  el('rect', { x: 0, y: SAFE.y1, width: W, height: H - SAFE.y1, ...shade }, g);
  el('rect', { x: 0, y: SAFE.y0, width: SAFE.x0, height: SAFE.y1 - SAFE.y0, ...shade }, g);
  el('rect', { x: SAFE.x1, y: SAFE.y0, width: W - SAFE.x1, height: SAFE.y1 - SAFE.y0, ...shade }, g);
  el(
    'rect',
    {
      x: SAFE.x0,
      y: SAFE.y0,
      width: SAFE.x1 - SAFE.x0,
      height: SAFE.y1 - SAFE.y0,
      fill: 'none',
      stroke: '#ff2d55',
      'stroke-width': 4,
      'stroke-dasharray': '18 12',
    },
    g
  );
  return {
    show(on) {
      g.setAttribute('display', on ? 'inline' : 'none');
    },
  };
}
