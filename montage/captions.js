// Captions as part of the picture.
//
// At home the words are warm white over the evening sky. In the story world they
// are written in ink on the page, above the painting. In both, the whole phrase is
// there at once and stands still. Only the key word of a line changes: scribes
// wrote the word that matters in red, so ours takes colour as it is spoken and
// keeps it. Mark it in lines.json with stars: "Allah *thanked* him".

import { el, SAFE, SAFE_CX } from '/engine/stage.js';
import { FONT } from '/engine/captions.js';
import { bare, cards as split } from './cards.js';

export { bare };

const LOOKS = {
  home: { fill: '#FFF6E0', key: '#FFC55C', stroke: '#2E1F18', width: 13, x: SAFE_CX },
  // On the page the words stand in the middle of the picture they belong to.
  page: { fill: '#3B2A20', key: '#B3412A', stroke: null, width: 0, x: 540 },
};

export class Captions {
  constructor(stage, { y = 424, size = 60, chars = 22 } = {}) {
    this.g = el('g', { 'data-ui': 'captions' }, stage.ui);
    Object.assign(this, { y, size, chars });
    this.cards = [];
    this.report = [];
    stage.track(this);
  }

  // look: a function of time giving 'home' or 'page', so that a line which runs over a
  // cut is always written for the world it is seen in.
  // words: [{ word, from, to }] from words.json, in seconds from the start of the line.
  add(tl, text, t0, t1, words, look = () => 'home') {
    this.tl = tl;
    const cards = split(text, this.chars);
    const count = text.trim().split(/\s+/).length;
    let n = 0;
    let lit = false;
    const made = cards.map((lines) => {
      const g = el('g', { display: 'none' }, this.g);
      const high = this.size * 1.2;
      const top = this.y + (lines.length === 1 ? high / 2 : 0);
      const keys = [];
      const start = n;
      const nodes = lines.map((line, row) => {
        const node = el('text', { x: SAFE_CX, y: top + row * high, 'text-anchor': 'middle', 'font-family': FONT, 'font-weight': 800, 'font-size': this.size, 'stroke-linejoin': 'round', 'paint-order': 'stroke', 'xml:space': 'preserve' }, g);
        line.split(' ').forEach((word, i, all) => {
          // A key phrase may run over several words: *thought well*.
          if (word.replace(/^["'“‘(]+/, '').startsWith('*')) lit = true;
          const span = el('tspan', {}, node);
          span.textContent = bare(word) + (i < all.length - 1 ? ' ' : '');
          if (lit) keys.push({ span, at: words?.[n] ? t0 + words[n].from : t0 + ((t1 - t0) * n) / count });
          if (/\*[.,!?:;"'”’)]*$/.test(word) && lit) lit = false;
          n++;
        });
        return node;
      });
      return { g, nodes, keys, from: words?.[start] ? t0 + words[start].from : t0 + ((t1 - t0) * start) / count, text: bare(lines.join(' ')) };
    });
    made.forEach((card, k) => {
      card.from = k ? card.from - 0.1 : t0;
      card.look = look;
    });
    // A line that follows closely takes the place of the one before.
    const before = this.cards.at(-1);
    if (before && before.until > t0) before.until = this.report.at(-1).until = t0;
    made.forEach((card, k) => {
      card.until = made[k + 1]?.from ?? t1 + 0.4;
      this.cards.push(card);
      this.report.push({ text: card.text, from: card.from, until: card.until });
    });
  }

  // The reference of the story, small and still, between two gold points.
  source(text, from, until, look) {
    const g = el('g', { display: 'none', 'data-ui': 'source' }, this.g);
    const node = el('text', { y: 326, 'text-anchor': 'middle', 'font-family': FONT, 'font-weight': 800, 'font-size': 36, 'letter-spacing': 1, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }, g);
    for (const [t, key] of [['\u25C6', 1], [`\u2002${text}\u2002`, 0], ['\u25C6', 1]]) {
      const span = el('tspan', key ? { 'font-size': 17, dy: -5 } : { dy: 5 }, node);
      if (key && node.childNodes.length === 1) span.setAttribute('dy', -5);
      span.textContent = t;
      if (key) (g.points ??= []).push(span);
    }
    this.cards.push({ g, nodes: [node], keys: g.points.map((span) => ({ span, at: -1 })), from, until, look, fit: true });
  }

  // Words that stand on the picture for a whole shot.
  write(lines, from, until, look = () => 'page') {
    const g = el('g', { display: 'none', 'data-ui': 'writing' }, this.g);
    const keys = [];
    const nodes = lines.map(({ text, y, size = 54, key = false }) => {
      const node = el('text', { y, 'text-anchor': 'middle', 'font-family': FONT, 'font-weight': 800, 'font-size': size, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }, g);
      const span = el('tspan', {}, node);
      span.textContent = text;
      if (key) keys.push({ span, at: -1 });
      return node;
    });
    this.cards.push({ g, nodes, keys, from, until, look, fit: true });
  }

  apply() {
    const t = this.tl ? this.tl.time() : -1;
    for (const card of this.cards) {
      const on = t >= card.from - 1e-6 && t < card.until - 1e-6;
      if (on !== card.on) card.g.setAttribute('display', (card.on = on) ? 'inline' : 'none');
      if (!on) continue;
      const name = card.look(t);
      const look = LOOKS[name];
      if (name !== card.dressed) {
        card.dressed = name;
        if (card.fit) for (const node of card.nodes) {
          // Nothing written may be wider than the safe part of the picture.
          const share = (SAFE.x1 - SAFE.x0) / node.getComputedTextLength();
          if (share < 1) node.setAttribute('font-size', Math.floor(Number(node.getAttribute('font-size')) * share));
        }
        card.fit = false;
        const half = Math.max(...card.nodes.map((node) => node.getComputedTextLength())) / 2;
        const x = Math.max(SAFE.x0 + half, Math.min(look.x, SAFE.x1 - half));
        card.box = { x0: x - half, x1: x + half };
        for (const span of card.nodes) span.setAttribute('x', x);
        for (const node of card.nodes) {
          node.setAttribute('fill', look.fill);
          node.setAttribute('stroke', look.stroke ?? 'none');
          node.setAttribute('stroke-width', look.width);
        }
        for (const key of card.keys) key.fill = null;
      }
      for (const key of card.keys) {
        const fill = t >= key.at - 1e-6 ? look.key : look.fill;
        if (fill !== key.fill) key.span.setAttribute('fill', (key.fill = fill));
      }
    }
  }
}
