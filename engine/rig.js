// Cut-out puppet built from SVG markup.
//
// Naming contract for character art (hand-coded or exported by an illustrator):
//   data-part="name" data-pivot="x,y"   a piece that turns around its joint
//   data-switch="name"                  a group of alternatives, each child has data-key
// Parts may be nested (forearm inside upper arm) and then follow their parent.

import { el, frag } from './stage.js';

// Place a puppet in a layer. root.s.x / root.s.y are its position in layer
// pixels, so moving a small character and a large one uses the same units.
export function rig(stage, markup, parent, { x = 0, y = 0, scale = 1, flip = false } = {}) {
  const outer = el('g', {}, parent);
  const inner = frag(markup, outer);
  inner.setAttribute('transform', `scale(${flip ? -scale : scale} ${scale})`);
  const root = stage.node(outer, [0, 0]);
  root.s.x = x;
  root.s.y = y;

  const parts = {};
  for (const part of inner.querySelectorAll('[data-part]')) {
    const pivot = (part.getAttribute('data-pivot') || '0,0').split(',').map(Number);
    parts[part.getAttribute('data-part')] = stage.node(part, pivot);
  }

  const switches = {};
  for (const group of inner.querySelectorAll('[data-switch]')) {
    switches[group.getAttribute('data-switch')] = stage.sw(group);
  }

  return { g: outer, root, parts, switches };
}
