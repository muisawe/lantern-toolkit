// A character on stage: loads the built model, dresses it in our materials,
// puts the drawn face on it, and offers simple ways to pose it.
//
// Directions and places are given in the character's own space: +x its left,
// +y up, +z the way it faces, in rig units (before the character is scaled).

import { THREE } from './kit.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { material } from './look.js';
import { drape } from './drape.js';
import { makeFace } from './face.js';
import { lie, usualComb } from './flow.js';
import { fuzz } from './fuzz.js';
import { plain as allSmooth } from './grain.js';
import { cast, slope } from './sculpt.js';
import { KNEEL } from './skeleton.js';
import { sways } from './sway.js';

const loader = new GLTFLoader();
const plain = (name) => name.replace(/[[\].:/]/g, '');
const V = (a) => (a.isVector3 ? a.clone() : new THREE.Vector3(...a));

// What the materials are made of when a cast file says nothing else: see grain.js.
const GRAIN = { cloth: { kind: 'weave' }, felt: { kind: 'felt' }, knit: { kind: 'felt', size: 0.0042, tone: 0.45 }, hair: { kind: 'strands' }, beard: { kind: 'strands', size: 0.005, tone: 0.7, locks: 0.55 }, fur: { kind: 'fur' }, skin: { kind: 'skin' } };
const SMOOTH = /sole|^bag$/; // leather and rubber underfoot, the inside of a mouth
const partOf = (name) => name.replace(/_\d+$/, ''); // a part that shares its name with a bone is loaded as head_1

// smooth: without the grain of its materials, to compare.
export async function actor(name, { rim, variant, smooth = allSmooth } = {}) {
  const module = await import(`/art3d/cast/${name}.js`);
  const stance = variant ?? module.VARIANTS?.[0];
  const info = module.default({ rigOnly: true, variant: stance });
  const feathered = info.rig.index['wing.l'] !== undefined; // the felt of birds stands for feathers, not for wool
  const file = module.VARIANTS && stance !== module.VARIANTS[0] ? `${name}-${stance}` : name;
  const gltf = await loader.loadAsync(`/models/cast/${file}.glb`);
  const root = new THREE.Group();
  root.name = name;
  root.add(gltf.scene);

  // ---------------------------------------------------------------- parts
  const parts = {};
  const bones = {};
  gltf.scene.traverse((object) => {
    if (object.isBone) bones[object.name] = object;
    if (!object.isSkinnedMesh) return;
    parts[object.name] = object;
    object.frustumCulled = false;
    object.castShadow = true;
    object.receiveShadow = true;
    const kind = object.material.name;
    const own = module.MATERIALS?.[partOf(object.name)] ?? module.MATERIALS?.[kind] ?? {};
    const grain = own.grain === undefined ? (SMOOTH.test(partOf(object.name)) || feathered ? null : GRAIN[kind]) : own.grain && { ...(GRAIN[kind]?.kind === (own.grain.kind ?? GRAIN[kind]?.kind) ? GRAIN[kind] : {}), ...own.grain };
    const draped = Object.keys(module.DRAPE?.parts ?? {}).some((n) => plain(n) === object.name);
    if (grain && !smooth) {
      // Hair needs to know which way it lies; cloth that is laid on a knee keeps its threads where they were.
      if (['strands', 'fur'].includes(grain.kind)) lie(object.geometry, module.COMB?.(partOf(object.name), info, stance) ?? usualComb(partOf(object.name), info), grain.lie);
      if (draped) object.geometry.setAttribute('restAt', object.geometry.attributes.position.clone());
    }
    object.material = material(kind, rim, { ...own, grain: smooth ? null : grain && { ...grain, still: draped } });
    object.material.name = kind;
  });
  const bone = (n) => {
    const b = bones[plain(n)];
    if (!b) throw new Error(`${name} has no bone "${n}"`);
    return b;
  };
  const rest = {};
  for (const [n, b] of Object.entries(bones)) rest[n] = { p: b.position.clone(), q: b.quaternion.clone() };

  // Standing clothes and relaxed hands first; the alternatives wait hidden.
  const seated = { on: (n) => n.endsWith('-seated'), off: (n) => /^(dress|hemband|hemstitches|robe|hem|trousers|slipper[lr]|sole[lr])$/.test(n) };
  for (const [n, part] of Object.entries(parts)) {
    if (seated.on(n) || n.endsWith('-kneeling')) part.visible = false;
    if (/^hand(open|point|hold)[lr]$/.test(n)) part.visible = false;
  }
  // The bare foot in a shoe is seen when the shoe is off, and not before: its toes came
  // through the leather.
  const bareIn = (n) => (/^shoe[lr]$/.test(n) ? parts[n.replace('shoe', 'bare')] : null);
  for (const n of Object.keys(parts)) if (bareIn(n)) bareIn(n).visible = false;

  // ---------------------------------------------------------------- face
  let face = null;
  if (module.FACE) {
    face = makeFace(module.FACE, {
      eye: (maps) =>
        new THREE.MeshPhysicalMaterial({ ...maps, emissive: '#FFFFFF', emissiveIntensity: 0.85, roughness: 0.45, specularIntensity: 0.1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      mouth: (maps) => new THREE.MeshPhysicalMaterial({ ...maps, roughness: 0.7, specularIntensity: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      brow: (color) => material('hair', rim, { vertexColors: false, color }),
    });
    const head = info.rig.joint.head;
    face.group.position.set(...info.headAt.map((v, i) => v - head[i]));
    face.group.scale.setScalar(info.headScale);
    if (info.headTurn) face.group.rotation.set(...info.headTurn, 'ZYX');
    bone('head').add(face.group);
    const movers = Object.values(parts).filter((p) => p.morphTargetDictionary);
    face.onChange = (state) => {
      for (const part of movers) {
        for (const [key, i] of Object.entries(part.morphTargetDictionary)) part.morphTargetInfluences[i] = state[key] ?? 0;
      }
      // Ears that move with the mood, in degrees: positive perks up, negative folds back.
      if (bones.earl) {
        const [l, r] = state.ears ?? [0, 0];
        for (const [b, k, v] of [[bones.earl, 1, l], [bones.earr, -1, r]]) b.rotation.set(THREE.MathUtils.degToRad(v > 0 ? -v * 0.5 : v * 0.4), THREE.MathUtils.degToRad(v * -0.6 * k), THREE.MathUtils.degToRad(v * k));
      }
    };
    face.onChange(face.state);
  }

  // ---------------------------------------------------------------- posing
  // Orientation and place of a bone in the character's own space.
  const chainQ = (b) => {
    const q = new THREE.Quaternion();
    for (let n = b; n && n !== root; n = n.parent) q.premultiply(n.quaternion);
    return q;
  };
  const chainM = (b) => {
    const m = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    for (let n = b; n && n !== root; n = n.parent) m.premultiply(local.compose(n.position, n.quaternion, n.scale));
    return m;
  };
  const atRest = new Map(Object.entries(bones).map(([n, b]) => [b, rest[n]]));
  const ONE = new THREE.Vector3(1, 1, 1);
  const CHILD = { upperarm: 'lowerarm', lowerarm: 'wrist', wrist: 'hand', upperleg: 'lowerleg', lowerleg: 'foot', foot: 'toes' };

  const J = info.rig.joint;
  const flatFoot = J['foot.l'] ? [0, J['toes.l'][1] - J['foot.l'][1], J['toes.l'][2] - J['foot.l'][2]] : null;

  const changed = new Map(); // parts switched by show(), as they were before

  // What the person designing a pose should know, said once.
  const said = new Set();
  const once = (text) => said.has(text) || (said.add(text), console.warn(text));

  const api = {
    name,
    variant: stance, // which of its bodies, for animals that have several
    root,
    parts,
    face,
    info,
    module,
    bone,
    where: (n) => new THREE.Vector3().setFromMatrixPosition(chainM(bone(n))),
    // How a bone has moved from its rest, as a matrix in the character's own space. What was
    // modelled round the body at rest is there now: a shoe on its foot, before it comes off.
    moved(n) {
      const still = new THREE.Matrix4();
      const local = new THREE.Matrix4();
      for (let b = bone(n); b && b !== root; b = b.parent) {
        const r = atRest.get(b);
        still.premultiply(r ? local.compose(r.p, r.q, ONE) : local.compose(b.position, b.quaternion, b.scale));
      }
      return chainM(bone(n)).multiply(still.invert());
    },

    reset() {
      // Whatever a pose hid or showed with show() comes back.
      for (const [part, was] of changed) part.visible = was;
      changed.clear();
      for (const [n, b] of Object.entries(bones)) {
        b.position.copy(rest[n].p);
        b.quaternion.copy(rest[n].q);
        b.scale.setScalar(1);
      }
      return api;
    },

    // Rotate a bone from its rest, in degrees about the character's axes:
    // x nods forward, y turns to its left, z leans to its right.
    turn(n, x = 0, y = 0, z = 0) {
      const e = new THREE.Euler(...[x, y, z].map(THREE.MathUtils.degToRad), 'YXZ');
      bone(n).quaternion.copy(rest[plain(n)].q).premultiply(new THREE.Quaternion().setFromEuler(e));
      return api;
    },

    // Shift the whole body: hips up, sideways, forward.
    shift(x = 0, y = 0, z = 0) {
      const b = bone('hips');
      b.position.copy(rest.hips.p).add(new THREE.Vector3(x, y, z));
      return api;
    },

    // Point a limb segment along a direction, turning as little as possible.
    aim(n, dir, roll = 0) {
      const [base, side] = n.split('.');
      const b = bone(n);
      const child = bone(`${CHILD[base]}.${side}`);
      const start = chainQ(b.parent).multiply(rest[plain(n)].q);
      const now = child.position.clone().normalize().applyQuaternion(start);
      const want = V(dir).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(now, want).multiply(start);
      if (roll) q.premultiply(new THREE.Quaternion().setFromAxisAngle(want, THREE.MathUtils.degToRad(roll)));
      b.quaternion.copy(chainQ(b.parent).invert().multiply(q));
      return api;
    },

    // Upper arm and forearm directions; bend is an extra direction for the hand.
    arm(side, upper, fore = upper, hand) {
      api.aim(`upperarm.${side}`, upper);
      api.aim(`lowerarm.${side}`, fore);
      api.aim(`wrist.${side}`, hand ?? fore);
      return api;
    },

    // foot: degrees the toes turn outward with the sole flat on the floor, or a
    // direction for them to point.
    leg(side, upper, lower = upper, foot = 0) {
      api.aim(`upperleg.${side}`, upper);
      api.aim(`lowerleg.${side}`, lower);
      const out = THREE.MathUtils.degToRad(foot) * (side === 'l' ? 1 : -1);
      api.aim(`foot.${side}`, Array.isArray(foot) ? foot : new THREE.Vector3(...flatFoot).applyAxisAngle(new THREE.Vector3(0, 1, 0), out));
      return api;
    },

    // A place on the head, given as a direction from its centre: where the
    // surface is and which way it faces. away lifts it off, in head units.
    touch(dir, { beard = false, away = 0 } = {}) {
      const make = (beard && module.FACE.mouthShape) || module.FACE.shape;
      const shape = make({ smile: face.state.smile, jaw: face.state.jaw });
      const d = V(dir).normalize();
      const at = cast(shape, d.clone().multiplyScalar(2.6).toArray(), d.clone().negate().toArray(), 3) ?? d.toArray();
      const normal = new THREE.Vector3(...slope(shape, ...at, [0, 0, 0], 0.03));
      const g = face.group;
      const m = chainM(bone('head')).multiply(new THREE.Matrix4().compose(g.position, g.quaternion, g.scale));
      return { point: new THREE.Vector3(...at).addScaledVector(normal, away).applyMatrix4(m), normal: normal.transformDirection(m) };
    },
    // Lay a hand on the face: its heel at one place, the fingers toward another.
    handOnFace(side, heel, tips, { beard = false, away = 0.11, pole, back = 0.02 } = {}) {
      const p = api.touch(heel, { beard, away });
      const q = api.touch(tips, { beard, away });
      const along = q.point.clone().sub(p.point).normalize();
      api.reach(side, p.point.clone().addScaledVector(along, -back), pole);
      return api.palm(side, along, p.normal.clone().add(q.normal).negate());
    },

    // Bring the wrist to a place; the elbow bends toward pole.
    reach(side, target, pole = [side === 'l' ? 0.5 : -0.5, -1, -0.3], kind = 'arm') {
      const [a, b, c] = kind === 'arm' ? ['upperarm', 'lowerarm', 'wrist'] : ['upperleg', 'lowerleg', 'foot'];
      const from = api.where(`${a}.${side}`);
      const l1 = bone(`${b}.${side}`).position.length();
      const l2 = bone(`${c}.${side}`).position.length();
      const to = V(target);
      const line = to.clone().sub(from);
      const over = line.length() / (l1 + l2);
      if (over > 1.06) once(`${name}: the ${side === 'l' ? 'left' : 'right'} ${kind} is too short by ${((over - 1) * 100).toFixed(0)}% for a place asked of it, so the ${kind === 'arm' ? 'hand' : 'foot'} stops on the way. Bring the place nearer, or lean the body toward it.`);
      const d = THREE.MathUtils.clamp(line.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
      line.normalize();
      const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
      const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
      const bend = V(pole);
      bend.addScaledVector(line, -bend.dot(line)).normalize();
      const joint = line.clone().multiplyScalar(along).addScaledVector(bend, out);
      api.aim(`${a}.${side}`, joint);
      api.aim(`${b}.${side}`, line.multiplyScalar(d).sub(joint));
      return api;
    },

    // Orient a hand: where the fingers point and where the palm faces.
    palm(side, fingers, faces) {
      const s = side === 'l' ? 1 : -1;
      const f = V(fingers).normalize();
      const p = V(faces);
      p.addScaledVector(f, -p.dot(f)).normalize();
      const basis = (x, y) => new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y));
      // At rest the fingers point along ±x and the palm faces down.
      const from = basis(new THREE.Vector3(s, 0, 0), new THREE.Vector3(0, -1, 0));
      const turn = new THREE.Quaternion().setFromRotationMatrix(basis(f, p).multiply(from.invert()));
      const restQ = new THREE.Quaternion();
      for (let n = bone(`hand.${side}`); n && n !== root; n = n.parent) restQ.premultiply((rest[n.name] ?? { q: n.quaternion }).q);
      const goal = turn.multiply(restQ);
      const hand = bone(`hand.${side}`);
      const wrist = bone(`wrist.${side}`);
      // Share the turn between wrist and hand, so the cuff twists gently.
      wrist.quaternion.copy(rest[plain(`wrist.${side}`)].q);
      const half = chainQ(wrist).slerp(goal.clone().multiply(rest[plain(`hand.${side}`)].q.clone().invert()), 0.5);
      wrist.quaternion.copy(chainQ(wrist.parent).invert().multiply(half));
      hand.quaternion.copy(chainQ(wrist).invert().multiply(goal));
      return api;
    },

    // Show one version of a part and hide its alternatives: hands({ l: 'point' }).
    hands(poses) {
      for (const [side, pose] of Object.entries(poses)) {
        for (const [n, part] of Object.entries(parts)) {
          const m = n.match(/^hand(\w+)([lr])$/);
          if (m && m[2] === side) part.visible = m[1] === pose;
        }
      }
      return api;
    },
    // Long garments have a second shape for sitting on the floor.
    sit(on = true) {
      const swaps = Object.keys(parts).some(seated.on);
      for (const [n, part] of Object.entries(parts)) {
        if (seated.on(n)) part.visible = on;
        else if (swaps && seated.off(n)) part.visible = !on;
      }
      return api;
    },
    // Down on the left knee, the right foot flat in front (KNEEL in skeleton.js), in the cut of
    // the clothes that was made for it. reset() undoes it.
    kneel() {
      api.leg('l', ...KNEEL.l, [0, -0.3, -1]).leg('r', ...KNEEL.r, 10);
      const wear = (part, on) => { if (!changed.has(part)) changed.set(part, part.visible); part.visible = on; };
      for (const [n, part] of Object.entries(parts)) {
        if (!n.endsWith('-kneeling')) continue;
        wear(part, true);
        const standing = parts[n.slice(0, -'-kneeling'.length)];
        if (standing) wear(standing, false);
      }
      return api.ground();
    },
    show(names, on = true) {
      for (const [n, part] of Object.entries(parts))
        if ([names].flat().some((k) => n === plain(k) || n.startsWith(plain(k)))) {
          const inside = bareIn(n);
          for (const o of inside ? [part, inside] : [part]) if (!changed.has(o)) changed.set(o, o.visible);
          part.visible = on;
          if (inside) inside.visible = !on;
        }
      return api;
    },

    // A frame of a KayKit clip, fitted to this character's proportions.
    play(clip, time) {
      const t = ((time % clip.duration) + clip.duration) % clip.duration;
      for (const track of clip.tracks) {
        const [n, what] = track.name.split('.');
        const b = bones[n];
        if (!b) continue;
        const value = track.createInterpolant().evaluate(t);
        if (what === 'quaternion') b.quaternion.fromArray(value);
        else if (what === 'position' && n === 'hips') b.position.fromArray(value).multiplyScalar(info.rig.hipsScale);
      }
      return api;
    },

    // Bring bones part of the way back to rest: 0 leaves them, 1 resets them.
    // Useful on a borrowed walk or run that swings wider than the clothes allow.
    soften(names, amount) {
      for (const n of names) bone(n).quaternion.slerp(rest[plain(n)].q, amount);
      return api;
    },

    // Raise or lower the whole body until its lowest visible point rests at this
    // height: for lying, crouching and kneeling.
    ground(height = 0) {
      root.updateMatrixWorld(true);
      const p = new THREE.Vector3();
      const back = root.matrixWorld.clone().invert();
      let low = Infinity;
      for (const part of Object.values(parts)) {
        if (!part.visible) continue;
        const { count } = part.geometry.attributes.position;
        for (let i = 0; i < count; i += 23) low = Math.min(low, part.getVertexPosition(i, p).applyMatrix4(part.matrixWorld).applyMatrix4(back).y);
      }
      bone('hips').position.y += height - low;
      root.updateMatrixWorld(true);
      return api;
    },

    // Hang something on a bone. The object is placed in the character's
    // rest-pose space and then follows the bone.
    hold(object, on) {
      object.updateMatrix();
      object.applyMatrix4(info.rig.bones[info.rig.index[on]].world.clone().invert());
      bone(on).add(object);
      return object;
    },
  };
  if (module.accessories) module.accessories(api, { THREE, material, rim, variant: stance });
  if (module.DRAPE) drape(api, module.DRAPE); // cloth that no leg goes through
  if (module.SWAY) sways(api, module.SWAY); // hair and cloth that come a little later
  // Fur that stands off the body. off(): without it, for a drawn page.
  api.fuzz = [];
  if (module.FUR && !smooth) {
    for (const [n, part] of Object.entries(parts)) {
      if (part.material.name !== 'fur') continue;
      const { coat, grain, ...more } = module.FUR;
      api.fuzz.push(fuzz(part, rim, { ...more, coat: coat(partOf(n), info, stance) }, { ...(module.MATERIALS?.fur ?? {}), grain: GRAIN.fur }));
    }
  }
  Object.defineProperty(root, 'actor', { value: api }); // so that a film finds its people (not in userData: that is copied and written as text)
  return api;
}

const clips = new Map();
export async function clip(name, file = 'General') {
  const url = `/models/candidates/kaykit-adventurers/KayKit_Adventurers_2.0_FREE/Animations/gltf/Rig_Medium/Rig_Medium_${file}.glb`;
  if (!clips.has(url)) clips.set(url, loader.loadAsync(url));
  const gltf = await clips.get(url);
  const found = gltf.animations.find((a) => a.name === name);
  if (!found) throw new Error(`No clip "${name}" in ${file}. Available: ${gltf.animations.map((a) => a.name).join(', ')}`);
  return found;
}
