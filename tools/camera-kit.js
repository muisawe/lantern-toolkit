// Helpers for placing cameras by measuring, not by guessing. tools/live.mjs puts them into the open
// film, so they are asked for with  --js :
//
//   tell(seen('small', 2.6))                      where every head, hand, face and body is in the picture, in pixels
//   tell(seen('small', 2.6, view), ['girl'])     the same through another camera { at, look, lens }, only these names
//   JSON.stringify(fit('small', 2.6, { h: 0.7, turn: 27, lens: 28 }, [['girl.head', 'top', 520], ['girl.face', 'cx', 455], ['ant3', 'bottom', 1238]]))
//        finds the camera that brings these edges to these pixels. h: its height; turn: how many degrees it
//        stands to the right of what it looks at; it finds distance, aim and sideways place. `off` in the answer
//        is what is left over in pixels: near 0 is solved, above 20 the wishes contradict each other.
//        Edges: top bottom left right cx cy wide. Three wishes for three unknowns.
//   aim('small', view [, view at the end])        try that camera on the shot until the next --reload
//   gaps(['small', 'well'])                       how far each head stays below its caption; below 0 it is touched
//   eyes()                                        how far the eye jumps over every cut
//
// Ants and other creatures of a crowd are called ant0, ant1 … in the order they stand in the scene.
(() => {
  const point = () => new T.Vector3();

  window.cloud = (id, t) => {
    const s = shot(id);
    F.pose(s, t);
    s.scene.updateMatrixWorld(true);
    const v = point();
    const out = {};
    const take = (key) => (out[key] ??= []).push([v.x, v.y, v.z]);
    for (const [who, a] of Object.entries({ ...(s.place?.people ?? {}), ...(s.who ?? {}) })) {
      if (!a.root.visible) continue;
      a.root.traverse((m) => {
        if (!m.isMesh) return;
        for (let p = m; p; p = p.parent) if (!p.visible) return;
        const count = m.geometry.attributes.position.count;
        const bones = m.isSkinnedMesh ? m.skeleton.bones.map((b) => b.name) : null;
        const { skinIndex, skinWeight } = m.geometry.attributes;
        let own = null; // the bone a loose thing hangs on
        if (!bones) for (let p = m; p && !own; p = p.parent) if (p.isBone) own = p.name;
        for (let i = 0; i < count; i += Math.max(1, Math.floor(count / 900))) {
          let bone = own;
          if (bones && skinIndex) {
            let most = 0;
            for (let k = 0; k < 4; k++) {
              const w = skinWeight.getComponent(i, k);
              if (w > most) [most, bone] = [w, bones[skinIndex.getComponent(i, k)]];
            }
          }
          m.localToWorld(m.getVertexPosition(i, v));
          take(who);
          const b = (bone ?? '').toLowerCase();
          if (b.startsWith('head')) take(`${who}.head`);
          else if (/^(hand|wrist)/.test(b)) take(`${who}.${b.endsWith('l') ? 'handL' : 'handR'}`);
        }
      });
      if (a.face?.group) {
        a.face.group.getWorldPosition(v);
        take(`${who}.face`);
      }
    }
    let n = 0;
    s.scene.traverse((o) => {
      if (o.name !== 'ant' && !o.userData?.ant) return;
      o.getWorldPosition(v);
      take(`ant${n++}`);
    });
    return out;
  };

  window.seen = (id, t, view, points = cloud(id, t)) => {
    const s = shot(id);
    const c = new T.PerspectiveCamera(view?.lens ?? view?.fov ?? s.camera.fov, 1080 / 1920, 0.1, 500);
    if (view) {
      c.position.set(...view.at);
      c.lookAt(...view.look);
    } else {
      c.position.copy(s.camera.position);
      c.quaternion.copy(s.camera.quaternion);
    }
    c.updateMatrixWorld(true);
    const v = point();
    return Object.fromEntries(Object.entries(points).map(([key, list]) => {
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of list) {
        v.set(...p).project(c);
        const [x, y] = [(v.x / 2 + 0.5) * 1080, (0.5 - v.y / 2) * 1920];
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], x);
        b[3] = Math.max(b[3], y);
      }
      return [key, b.map(Math.round)];
    }));
  };

  window.tell = (boxes, only) => Object.entries(boxes)
    .filter(([k]) => !only || only.some((x) => k.startsWith(x)))
    .map(([k, b]) => `${k.padEnd(16)} x ${b[0]}–${b[2]}  y ${b[1]}–${b[3]}`).join('\n');

  window.aim = (id, a, b = a) => {
    const s = shot(id);
    const view = (v) => ({ at: [...v.at], look: [...v.look], fov: v.lens ?? v.fov ?? 28 });
    s.move = { ...s.move, name: 'try', a: view(a), b: view(b) };
    return `${id} looks through the new camera until the next reload`;
  };

  window.fit = (id, t, { h = 0.8, turn = 0, lens = 28, z0 = 5, zl = 1.6, x0 = 0, y0 = 0.4 } = {}, wishes = []) => {
    const all = cloud(id, t);
    for (const [k] of wishes) if (!all[k]) throw new Error(`There is no "${k}" in ${id} at ${t} s. There are: ${Object.keys(all).join(' ')}`);
    const points = Object.fromEntries(wishes.map(([k]) => [k, all[k]]));
    const view = ([z, y, x]) => ({ at: [x + (z - zl) * Math.tan((turn * Math.PI) / 180), h, z], look: [x, y, zl], lens });
    const cost = (p) => {
      const boxes = seen(id, t, view(p), points);
      return wishes.reduce((sum, [k, edge, px, weight = 1]) => {
        const [l, top, r, bottom] = boxes[k];
        const at = { left: l, right: r, top, bottom, cx: (l + r) / 2, cy: (top + bottom) / 2, wide: r - l }[edge];
        return sum + weight * (at - px) ** 2;
      }, 0);
    };
    let p = [z0, y0, x0];
    let best = cost(p);
    let step = [0.6, 0.15, 0.15];
    for (let i = 0; i < 400 && Math.max(...step) > 0.0006; i++) {
      let moved = false;
      for (const k of [0, 1, 2]) for (const sign of [1, -1]) {
        const q = [...p];
        q[k] += sign * step[k];
        const c = cost(q);
        if (c >= best) continue;
        [best, p, moved] = [c, q, true];
        break;
      }
      if (!moved) step = step.map((s) => s / 2);
    }
    const w = view(p);
    const short = (list) => list.map((x) => +x.toFixed(3));
    return { view: { at: short(w.at), look: short(w.look), lens }, off: +Math.sqrt(best).toFixed(1) };
  };

  // The same numbers as montage/checks.js, but before anything is wrong, and in finer steps.
  window.gaps = (ids, step = 0.25) => F.survey(step).filter((x) => !ids || ids.includes(x.id)).map(({ id, heads }) => {
    const least = {};
    for (const h of heads) {
      const card = F.captions.report.find((c) => h.t >= c.from && h.t < c.until);
      const top = h.y - h.r;
      if (!card || h.x <= 120 || h.x >= 960 || top + 2 * h.r <= 370) continue;
      const gap = Math.round(top - (card.text.length > 22 ? 512 : 478) - 8);
      if (!(gap >= (least[h.name]?.gap ?? Infinity))) least[h.name] = { gap, t: (h.t - shot(id).start).toFixed(2) };
    }
    return `${id.padEnd(10)} ${Object.entries(least).map(([who, w]) => `${who} ${w.gap} px at ${w.t} s`).join('   ') || 'no head under a caption'}`;
  }).join('\n');

  window.eyes = () => {
    const all = F.survey(9);
    return all.slice(0, -1).map((a, i) => {
      const [p, q] = [a.eye.out, all[i + 1].eye.in];
      const cut = `${a.id} > ${all[i + 1].id}:`.padEnd(24);
      return p && q ? `${cut} ${p} to ${q}, ${Math.hypot(p[0] - q[0], p[1] - q[1]).toFixed(0)} px` : `${cut} no eye given`;
    }).join('\n');
  };
})()
