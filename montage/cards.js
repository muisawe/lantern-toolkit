// Break a spoken line into caption cards of one or two short lines. Plain text in,
// [[line, line], [line], ...] out. All ways of cutting are compared, and the one that
// reads best wins: a card should hold one thought, never a word or two left over.

export const bare = (text) => text.replaceAll('*', '');

const WEAK = new Set('a an the and or but so to of in on at by for with from as is was are were be that this his her their our my your he she it they we i if not no who which into than then'.split(' '));
const plain = (w) => bare(w).toLowerCase().replace(/[^a-z']/g, '');
const ends = (w) => /[.!?]["'”’)*]*$/.test(w);
const pauses = (w) => /[,;:]["'”’)*]*$/.test(w);

// The most even way to lay words over two lines, or null when they do not fit.
function lay(words, chars) {
  const all = bare(words.join(' '));
  if (all.length <= chars) return { lines: [words.join(' ')], cost: 0 };
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const [a, b] = pair.map((x) => bare(x).length);
    if (Math.max(a, b) > chars + 1) continue;
    const w = words[i - 1];
    const cost = Math.abs(a - b) * 0.35 + (ends(w) ? -4 : pauses(w) ? -2.5 : WEAK.has(plain(w)) ? 3 : 0);
    if (!best || cost < best.cost) best = { lines: pair, cost };
  }
  return best;
}

export function cards(text, chars = 22) {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const best = [{ cost: 0, from: 0, lines: [] }];
  for (let j = 1; j <= words.length; j++) {
    best[j] = { cost: Infinity };
    for (let i = j - 1; i >= 0; i--) {
      const part = words.slice(i, j);
      const laid = lay(part, chars);
      if (!laid) {
        if (part.length === 1) laid ?? (best[j] = { cost: best[i].cost + 50, from: i, lines: [part[0]] }); // one very long word
        break;
      }
      const last = part.at(-1);
      let cost = best[i].cost + laid.cost + 3;
      if (!ends(last) && j < words.length) cost += pauses(last) ? 3 : WEAK.has(plain(last)) ? 18 : 9;
      cost += part.slice(0, -1).filter(ends).length * 4;
      const length = bare(part.join(' ')).length;
      if (length < 15 && !(i === 0 && j === words.length)) cost += (15 - length) * 1.1;
      if (cost < best[j].cost) best[j] = { cost, from: i, lines: laid.lines };
    }
  }
  const out = [];
  for (let j = words.length; j > 0; j = best[j].from) out.unshift(best[j].lines);
  return out;
}
