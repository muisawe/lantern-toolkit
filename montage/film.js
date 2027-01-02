// The cut sheet. An episode is written as a list of shots and joins, and the
// voice decides how long everything lasts.
//
//   const film = new Film({ gl, svg, lines, timing, words });
//   film
//     .shot('ants', { ...home, move: push(view), say: 'l01', lead: 1.2, tail: 0.6, play(tl, s) { ... } })
//     .cut()
//     .shot('lamp', { ...home2, say: 'l02', lead: -0.4 })
//     .join('lanternThrow', { for: 2.6, settings: { lamp } })
//     .shot('valley', { ...story, say: 'l03', lead: 1.6 });
//   film.build();
//
// lead  seconds from the first picture of the shot to its first word.
//       Below zero the voice starts over the shot before (a J-cut).
// tail  seconds from the last word to the end of the shot.
//       Below zero the voice runs on over the next shot (an L-cut).
// least the shortest the shot may be.
//
// source   the reference, written small above the captions while the shot is seen.
// writing  [{ text, y, size, key }] words that stand on the picture, for a title or an end card.
// eye      what the eye is on: a thing or a point, or { in, out } for the first and the last
//          moment of the shot. The checker measures how far the eye must travel over a cut.
// sacred   one sentence for the reviewer: what the picture shows while a prophet, an angel
//          or the jinn are named.
//
// A line with "recited": true in lines.json holds words recited in Arabic. No effect and no
// background is heard with it, and no machine may speak it: record a person.
//
// why      the reason for breaking a rule of the checker in this shot.
// reset    puts back whatever a join may have changed; called before every pose.
//
// Inside play(tl, s), time starts at 0 with the shot:
//   s.at('l02')            when the line starts       s.end('l02')   when it ends
//   s.on('l02', 'lantern') when that word is spoken   s.len          length of the shot
//   s.sound('latch', t)    a sound at that moment
//   s.sound('paw', t, { of: cat.face.group })   and from the side where that thing is seen. Also a point
//          [x, y, z], a list of things (the middle of those in the picture), or a function that gives one
//
// echo     the place that answers the sounds of this shot, one of PLACES in rules.js: 'well'. At home it is
//          the courtyard by itself, and in the story nothing, for that is told under an open sky.

import gsap from 'gsap';
import { THREE } from '/engine3d/kit.js';
import { manner } from '/engine3d/manner.js';
import { follow, settle } from '/engine3d/sway.js';
import { Stage } from '/engine/stage.js';
import { Projector } from './projector.js';
import { Captions, bare } from './captions.js';
import { place, speed, still } from './moves.js';

const FPS = 24;
const HUSH = 0.9; // a background needs 0.7 s to fade away
const frame = (t) => Math.round(t * FPS) / FPS;
const plain = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, '');

export class Film {
  constructor({ gl, svg, lines, timing = {}, words = {}, lips = {}, width = 1080, height = 1920, captions = {} }) {
    this.projector = new Projector(gl, { width, height });
    this.overlay = new Stage(svg, { background: null });
    this.captions = new Captions(this.overlay, captions);
    this.lines = new Map(lines.map((l) => [l.id, l]));
    this.timing = timing;
    this.words = words;
    this.lips = lips; // where each sound falls, for the mouths: montage/tools/lips.mjs
    this.items = [];
    this.master = gsap.timeline({ paused: true });
    this.sounds = [];
    this.cues = [];
  }

  // ---------------------------------------------------------------- writing
  shot(id, spec) {
    if (this.items.some((s) => s.id === id)) throw new Error(`Two shots are called "${id}"`);
    if (!spec.scene || !spec.camera) throw new Error(`Shot "${id}" needs a scene and a camera`);
    this.items.push({ id, lead: 0.5, tail: 0.5, least: 2, gap: 0.45, world: 'home', join: null, ...spec, say: [spec.say ?? []].flat() });
    return this;
  }
  join(kind, options = {}) {
    const last = this.items.at(-1);
    if (!last) throw new Error('A join needs a shot before it');
    last.join = { kind, for: 1.2, ...options };
    return this;
  }
  // hand: what the first shot gives to the next one. See docs/montage-style.md.
  cut(options = {}) {
    return this.join('cut', { ...options, for: 0 });
  }

  length(id) {
    const line = this.lines.get(id);
    if (!line) throw new Error(`No line "${id}" in lines.json`);
    return this.timing[id] ?? Math.max(1.2, line.text.split(/\s+/).length / 2.2);
  }

  // When a word of a line is spoken, from the start of the line.
  wordTime(id, word, nth = 1) {
    const list = this.words[id];
    const want = plain(word);
    if (list) {
      const hits = list.filter((w) => plain(w.word) === want);
      if (hits.length < nth) throw new Error(`"${word}" is not in ${id}: ${list.map((w) => w.word).join(' ')}`);
      return hits[nth - 1].from;
    }
    const all = bare(this.lines.get(id).text).split(/\s+/).map(plain);
    const i = all.indexOf(want);
    if (i < 0) throw new Error(`"${word}" is not in ${id}: ${all.join(' ')}`);
    return (this.length(id) * i) / all.length;
  }

  // ---------------------------------------------------------------- building
  build({ end = 0 } = {}) {
    const { master, items } = this;
    let cursor = 0;
    let voiceFree = 0;
    items.forEach((s, i) => {
      s.start = frame(cursor);
      let t = s.start + s.lead;
      s.spoken = {};
      for (const entry of s.say) {
        const { id, after = null } = typeof entry === 'string' ? { id: entry } : entry;
        if (after !== null && Object.keys(s.spoken).length) t += after - s.gap;
        const dur = this.length(id);
        if (t < 0) throw new Error(`Shot "${s.id}": line ${id} would start before the film does`);
        if (t < voiceFree - 1e-6) throw new Error(`Shot "${s.id}": line ${id} starts ${(voiceFree - t).toFixed(2)} s before the last voice is done. Give the shot more lead.`);
        s.spoken[id] = [t, t + dur];
        this.cues.push({ id, start: t, dur, shot: s.id, ...(this.lines.get(id).recited ? { recited: true } : {}) });
        voiceFree = t + dur;
        t += dur + s.gap;
      }
      const last = s.say.length ? voiceFree + s.tail : s.start + (s.for ?? s.least);
      s.stop = frame(Math.max(s.start + s.least, last));
      s.len = s.stop - s.start;
      const over = s.join && i < items.length - 1 ? s.join.for : 0;
      s.out = frame(s.stop + over); // last moment it can be seen
      cursor = s.stop;
    });
    this.duration = frame(items.at(-1).stop + end);

    for (const s of items) {
      const tl = gsap.timeline();
      const local = {
        start: s.start,
        len: s.len,
        over: s.out - s.start,
        at: (id) => this.need(s, id)[0] - s.start,
        end: (id) => this.need(s, id)[1] - s.start,
        on: (id, word, nth) => this.need(s, id)[0] - s.start + this.wordTime(id, word, nth),
        sound: (name, t = 0, options = {}) => this.sounds.push({ name, at: s.start + t, shot: s.id, ...options }),
      };
      if (s.play) s.play(tl, local);
      tl.set({}, {}, s.out - s.start);
      s.tl = tl.paused(true);
      for (const bed of [s.bed ?? []].flat()) {
        const b = typeof bed === 'string' ? { name: bed } : bed;
        this.sounds.push({ bed: true, at: s.start, until: s.out, shot: s.id, ...b });
      }
    }
    // Beds that go on through a cut are one long bed.
    const beds = this.sounds.filter((b) => b.bed).sort((a, b) => a.at - b.at);
    const joined = [];
    for (const b of beds) {
      const same = joined.findLast((j) => j.name === b.name && Math.abs((j.gain ?? 0) - (b.gain ?? 0)) < 0.01 && b.at <= j.until + 0.05);
      if (same) same.until = Math.max(same.until, b.until);
      else joined.push({ ...b });
    }
    // Nothing sounds under words that are recited in Arabic: the backgrounds stop before
    // them and come back after. In lines.json such a line says  "recited": true.
    const quiet = this.cues.filter((c) => c.recited).map((c) => [c.start - HUSH, c.start + c.dur + 0.2]);
    const parted = quiet.reduce((all, [a, b]) => all.flatMap((s) => (s.at < b && s.until > a ? [{ ...s, until: a }, { ...s, at: b }].filter((x) => x.until - x.at > 0.1) : [s])), joined);
    this.sounds = [...this.sounds.filter((s) => !s.bed), ...parted];

    this.captions.tl = master;
    for (const cue of this.cues) {
      const line = this.lines.get(cue.id);
      if (line.caption !== false) this.captions.add(master, line.text, cue.start, cue.start + cue.dur, this.words[cue.id], (t) => this.paperAt(t));
    }
    // The reference stays put for as long as neighbouring shots share it.
    const notes = [];
    for (const s of items) {
      const joined = items[items.indexOf(s) - 1]?.join.for ? items[items.indexOf(s) - 1].out : s.start; // not before the join is over
      if (s.writing) this.captions.write(s.writing, joined, s === items.at(-1) ? s.stop + 1 : s.stop, s.world === 'card' ? undefined : (t) => this.paperAt(t));
      if (!s.source) continue;
      const last = notes.at(-1);
      if (last?.text === s.source && Math.abs(last.until - s.start) < 0.01) last.until = s.stop;
      else {
        notes.push({ text: s.source, from: joined, until: s.stop });
      }
    }
    for (const n of notes) this.captions.source(n.text, n.from, n.until, (t) => this.paperAt(t));
    this.notes = notes;
    master.set({}, {}, this.duration);
    // Run everything once, so that every tween knows where it truly starts.
    master.time(this.duration).time(0);
    for (const s of items) s.tl.time(s.tl.duration()).time(0);
    return this;
  }

  need(s, id) {
    if (!s.spoken[id]) throw new Error(`Shot "${s.id}" does not say ${id}`);
    return s.spoken[id];
  }

  // Which world a caption is read in at time t.
  paperAt(t) {
    const { items } = this;
    const i = items.findLastIndex((s) => t >= s.start - 1e-6);
    const before = items[i - 1];
    let s = items[i];
    if (before && t < before.out - 1e-6 && (t - before.stop) / (before.out - before.stop) < 0.6) s = before;
    const page = typeof s.page === 'function' ? s.page() : s.page;
    return page && (page.open ?? 0) < 0.08 ? 'page' : 'home';
  }

  // ---------------------------------------------------------------- showing
  pose(s, t) {
    // On twos: the figures change 12 times a second, the camera stays smooth.
    const held = s.twos ? Math.floor(t * 12 + 1e-4) / 12 : t;
    const follows = this.trail(s); // before the pose: it goes through the whole shot once
    this.act(s, held);
    follows(held);
    place(s.camera, s.move ?? (s.move = still(s.view)), s.len ? t / s.len : 0);
  }

  act(s, t) {
    manner.quiet = !!s.sacred; // nobody adds a movement of their own there
    s.reset?.();
    s.tl.time(Math.min(s.tl.duration(), Math.max(0, t)));
    if (s.update) s.update(t, s);
  }

  // Loose hair and cloth come after the body (engine3d/sway.js). Their way through the whole
  // shot is worked out when the shot is first seen, so any moment can be shown first.
  trail(s) {
    if (s.follows) return s.follows;
    const actors = new Set(Object.values(s.who ?? {}));
    s.scene.traverse((o) => o.actor && actors.add(o.actor));
    const loose = [...actors].filter((a) => a.sways);
    if (s.sacred || !loose.length) s.follows = () => settle(loose);
    else {
      manner.sketch = true; // faces are not drawn while nobody looks
      try {
        s.follows = follow(loose, s.out - s.start, s.twos ? 1 / 12 : 1 / 24, (t) => this.act(s, t));
      } finally {
        manner.sketch = false;
      }
    }
    return s.follows;
  }

  seek(time) {
    const t = Math.max(0, Math.min(this.duration, time));
    this.master.time(t);
    const { items, projector } = this;
    let i = items.findLastIndex((s) => t >= s.start - 1e-6);
    const now = items[i];
    const before = items[i - 1];
    let dress = null;
    const view = (s) => ({
      ...s,
      update: (_, shift = 0) => {
        this.pose(s, t - s.start + shift);
        dress?.();
      },
    });
    if (before?.join.for && t < before.out - 1e-6) {
      const p = (t - before.stop) / (before.out - before.stop);
      const { kind, settings = {}, back = false } = before.join;
      // dress(p): change things in either world while the join runs. p always counts
      // the way the transition was written, also on the road back.
      if (before.join.dress) dress = () => before.join.dress(back ? 1 - p : p);
      const ready = typeof settings === 'function' ? settings({ from: before, to: now, p }) : settings;
      // back: the same passage seen the other way round, for the road home.
      if (back) projector.join(kind, { from: view(now), to: view(before), p: 1 - p, time: t, settings: ready });
      else projector.join(kind, { from: view(before), to: view(now), p, time: t, settings: ready });
    } else projector.show(view(now));
    this.overlay.render();
  }

  // Where things are seen, without drawing anything: what the eye is on at both ends of
  // every shot, and every head while the shot runs. In pixels. For the checker.
  survey(step = 0.5) {
    const { width, height } = this.projector;
    const seen = (camera, v) => {
      const q = v.clone().project(camera);
      return [Math.round((q.x / 2 + 0.5) * width), Math.round((0.5 - q.y / 2) * height)];
    };
    const spot = (thing) => {
      const x = typeof thing === 'function' ? thing() : thing;
      if (x?.isObject3D) return x.getWorldPosition(new THREE.Vector3());
      return x?.isVector3 ? x : new THREE.Vector3(...x);
    };
    const pose = (s, t) => {
      this.pose(s, t);
      s.scene.updateMatrixWorld(true);
    };
    return this.items.map((s, i) => {
      const before = this.items[i - 1];
      const from = before?.join.for ? before.out - s.start : 0;
      const at = {};
      if (s.eye) {
        const pair = s.eye.in || s.eye.out ? s.eye : { in: s.eye, out: s.eye };
        for (const [end, t] of [['in', from], ['out', s.len]]) {
          if (!pair[end]) continue;
          pose(s, t);
          at[end] = seen(s.camera, spot(pair[end]));
        }
      }
      const heads = [];
      for (let t = from; t <= s.len + 1e-6; t += step) {
        const people = Object.entries(s.who ?? {}).filter(([, a]) => a.face);
        if (!people.length) break;
        pose(s, t);
        for (const [name, a] of people) {
          const g = a.face.group;
          const mid = g.getWorldPosition(new THREE.Vector3());
          const r = g.getWorldScale(new THREE.Vector3()).x;
          const [x, y] = seen(s.camera, mid);
          const top = seen(s.camera, mid.clone().add(new THREE.Vector3(0, r, 0)))[1];
          heads.push({ t: s.start + t, name, x, y, r: y - top });
        }
      }
      return { id: s.id, eye: at, heads };
    });
  }

  // From which side every effect is heard: for each of this.sounds its way over the picture, as
  // [seconds from its start, -1 (left edge) to 1 (right edge)], or null. Nothing is drawn for it.
  // lengths: how long each of them sounds
  sides(lengths = [], step = 0.2) {
    const v = new THREE.Vector3();
    return this.sounds.map((x, i) => {
      const s = x.of && this.items.find((o) => o.id === x.shot);
      if (!s) return null;
      const way = [];
      const end = Math.max(x.at, Math.min(x.at + (lengths[i] ?? 3), s.out));
      for (let t = x.at; t < end + step; t += step) {
        this.pose(s, Math.min(s.out, Math.max(s.start, t)) - s.start);
        s.scene.updateMatrixWorld(true);
        s.camera.updateMatrixWorld(true);
        const given = typeof x.of === 'function' ? x.of() : x.of;
        const seen = (Array.isArray(given) && typeof given[0] !== 'number' ? given : [given]).map((thing) => {
          if (thing.isObject3D) thing.getWorldPosition(v);
          else if (thing.isVector3) v.copy(thing);
          else v.set(...thing);
          v.project(s.camera);
          return [v.x, v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1];
        });
        const inside = seen.filter(([, here]) => here);
        const of = inside.length ? inside : seen;
        const side = of.reduce((a, [p]) => a + p, 0) / Math.max(1, of.length);
        way.push([+(t - x.at).toFixed(3), +Math.min(1, Math.max(-1, side)).toFixed(3)]);
      }
      return way;
    });
  }

  // Everything the checker and the mixer need to know, as plain data.
  sheet() {
    return {
      voices: this.voices,
      duration: this.duration,
      shots: this.items.map((s) => ({
        id: s.id, world: s.world, start: s.start, stop: s.stop, len: s.len, say: Object.entries(s.spoken).map(([id, [a, b]]) => ({ id, from: a, to: b })),
        move: s.move?.name ?? 'still', speed: s.move ? speed(s.move, s.len) : 0,
        source: s.source ?? null,
        page: !!s.page,
        twos: !!s.twos,
        sacred: s.sacred ?? null,
        echo: s.echo !== undefined ? s.echo : s.world === 'home' ? 'courtyard' : null,
        why: s.why ?? null,
        join: s.join ? { kind: s.join.kind, for: s.join.for, back: !!s.join.back, hand: s.join.hand ?? null, why: s.join.why ?? null } : null,
      })),
      cues: this.cues,
      sounds: this.sounds.map(({ of, ...x }) => (of ? { ...x, side: true } : x)), // where it comes from: sides()
      captions: this.captions.report,
      words: this.cues.flatMap((c) => (this.words[c.id] ?? []).map((w) => ({ id: c.id, word: w.word, from: c.start + w.from, to: c.start + w.to }))),
      lines: this.cues.map((c) => ({ id: c.id, text: bare(this.lines.get(c.id).text), speaker: this.lines.get(c.id).speaker ?? null })),
      notes: this.notes,
    };
  }
}
