// What an open film can measure about itself. `jumps` and `where` run inside the page
// (page.evaluate); `jumpWords` turns the numbers into a line for a person to read.
// Used by tools/jumps.mjs and tools/live.mjs.

// Walk through these shots frame by frame, without drawing: which joint travels furthest
// between two frames, and which bone leaves its place in the body.
export const jumps = async (ids) => {
  const { Vector3 } = await import('three');
  const v = new Vector3();
  const joints = ['hips', 'chest', 'neck', 'head', 'hand.l', 'hand.r', 'foot.l', 'foot.r', 'frontpaw.l', 'frontpaw.r', 'tail2'];
  return window.__film.items.filter((s) => ids.includes(s.id)).map((s) => {
    const far = {}; // joint: the longest step
    const loose = {}; // bone: how far it left its place
    const last = {};
    const first = {};
    const people = Object.entries(s.who ?? {}).map(([who, a]) => {
      const bones = [];
      a.root.traverse((o) => o.isBone && bones.push([o.name, o]));
      return [who, a, bones];
    });
    for (let i = 0; i <= Math.round((s.over ?? s.len) * 24); i++) {
      const t = i / 24;
      window.__film.pose(s, t);
      s.scene.updateMatrixWorld(true);
      for (const [who, a, bones] of people) {
        if (!a.root.visible) continue;
        for (const [n, b] of bones) {
          const key = `${who} ${n}`;
          first[key] ??= b.position.clone();
          const d = /^(root|hips)$/.test(n) ? 0 : first[key].distanceTo(b.position);
          if (d > (loose[key]?.[0] ?? 0)) loose[key] = [d, t];
        }
        for (const n of joints) {
          let b = null;
          try {
            b = a.bone(n);
          } catch {
            continue; // this body has no such joint
          }
          if (!b) continue;
          b.getWorldPosition(v).project(s.camera);
          const p = [(v.x / 2 + 0.5) * 1080, (0.5 - v.y / 2) * 1920];
          const key = `${who} ${n}`;
          const d = last[key] ? Math.hypot(p[0] - last[key][0], p[1] - last[key][1]) : 0;
          if (d > (far[key]?.[0] ?? 0)) far[key] = [d, t];
          last[key] = p;
        }
      }
    }
    const top = (o) => Object.entries(o).sort((x, y) => y[1][0] - x[1][0]).slice(0, 3).map(([k, [d, t]]) => ({ what: k, d, t }));
    return { id: s.id, twos: !!s.twos, people: people.length, far: top(far), loose: top(loose) };
  });
};

// Figures of the story world move on every second frame, so their steps are twice as long.
export const jumpWords = (s, limit = 60) => {
  if (!s.people) return { found: 0, line: '' };
  const allowed = s.twos ? limit * 2 : limit;
  const words = [
    ...s.far.filter((f) => f.d > allowed).map((f) => `JUMP     ${f.what} ${f.d.toFixed(0)} px in one frame at ${f.t.toFixed(2)} s`),
    ...s.loose.filter((f) => f.d > 0.25).map((f) => `STRETCH  ${f.what} leaves its place by ${f.d.toFixed(2)} units at ${f.t.toFixed(2)} s`),
  ];
  const calm = `calm; the longest step is ${s.far[0]?.d.toFixed(0) ?? 0} px, ${s.far[0]?.what ?? ''} at ${s.far[0]?.t.toFixed(2) ?? 0} s`;
  return { found: words.length, line: `${s.id.padEnd(20)} ${words.length ? words.join(`\n${' '.repeat(21)}`) : calm}` };
};

// Where every actor ends in the picture at these moments ([shot, seconds in it]): pixels of
// 1080 x 1920, with whatever the actor wears or holds.
export const where = async (moments) => {
  const [{ Vector3 }, { place }] = await Promise.all([import('three'), import('/montage/moves.js')]);
  const v = new Vector3();
  return moments.map(([id, t]) => {
    const s = window.__film.items.find((x) => x.id === id);
    window.__film.pose(s, t);
    if (s.move) place(s.camera, s.move, t / s.len);
    s.scene.updateMatrixWorld(true);
    const actors = Object.entries(s.who ?? {}).filter(([, a]) => a.root.visible).map(([name, a]) => {
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      a.root.traverse((m) => {
        if (!m.isMesh) return;
        for (let p = m; p; p = p.parent) if (!p.visible) return;
        const n = m.geometry.attributes.position.count;
        for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 1500))) {
          m.localToWorld(m.getVertexPosition(i, v)).project(s.camera);
          const [x, y] = [(v.x / 2 + 0.5) * 1080, (0.5 - v.y / 2) * 1920];
          b[0] = Math.min(b[0], x);
          b[1] = Math.min(b[1], y);
          b[2] = Math.max(b[2], x);
          b[3] = Math.max(b[3], y);
        }
      });
      return [name, b.map(Math.round)];
    });
    return { id, t, story: !!s.twos, actors };
  });
};
