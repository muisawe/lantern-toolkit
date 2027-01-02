// The rules of our style, checked on a cut sheet. Plain data in, a list of findings
// out: { level: 'FAIL' | 'note' | 'ok', rule, text, shot }. Used by the command
// tools/check.mjs and by the editing table in lab/.

import { HANDS, JOINS, LIMITS as L, NAMED, PRESENCE } from './rules.js';

const at = (t) => `${t.toFixed(1)} s`;
const f2 = (x) => x.toFixed(2);

export function checkSheet(sheet, survey = []) {
  const out = [];
  const say = (level) => (rule, text, shot = null) => out.push({ level, rule, text, shot });
  const [fail, note, good] = ['FAIL', 'note', 'ok'].map(say);
  const { shots, cues, words = [], captions, sounds, duration } = sheet;
  const film = shots.filter((s) => s.world !== 'card');
  const excused = (s) => !!s.why;
  const over = (s) => (s.join?.for ?? 0);

  // Rhythm. A shot is seen from the end of the join before it to the start of the next.
  const seen = film.map((s) => {
    const i = shots.indexOf(s);
    return { s, len: s.len - (i ? over(shots[i - 1]) : 0) / 2 + over(s) / 2 };
  });
  for (const { s, len } of seen) {
    if (len < L.shot.min) (excused(s) ? note : fail)('shot length', `"${s.id}" is seen for ${f2(len)} s, at least ${L.shot.min} s`, s.id);
    if (len > L.shot.max) (excused(s) ? note : fail)('shot length', `"${s.id}" is seen for ${f2(len)} s, at most ${L.shot.max} s`, s.id);
    if (s.speed > L.camera.speed) (excused(s) ? note : fail)('camera', `"${s.id}" moves ${s.speed.toFixed(3)} of the frame a second, at most ${L.camera.speed}`, s.id);
  }
  const mean = seen.reduce((n, x) => n + x.len, 0) / seen.length;
  if (mean < L.shot.meanMin || mean > L.shot.meanMax) note('rhythm', `the average shot is ${f2(mean)} s, we aim for ${L.shot.meanMin} to ${L.shot.meanMax}`);
  else good('rhythm', `${film.length} shots, ${f2(mean)} s on average`);

  if (duration > L.film.max + 0.05) fail('film length', `${f2(duration)} s, at most ${L.film.max} s. Shorten the text or the pauses`);
  else good('film length', `${f2(duration)} s`);

  // Joins: one meaning each.
  const used = {};
  const silent = [];
  shots.slice(0, -1).forEach((s, i) => {
    const next = shots[i + 1];
    const j = s.join ?? { kind: 'cut', for: 0, hand: null };
    const rule = JOINS[j.kind];
    const place = `${s.id} > ${next.id}`;
    if (!rule) return fail('join', `${place}: "${j.kind}" is not one of our joins`, s.id);
    used[j.kind] = (used[j.kind] ?? 0) + 1;
    const card = next.world === 'card';
    const same = s.world === next.world;
    if (!card) {
      if (rule.where === 'same' && !same) fail('join', `${place}: the two worlds meet only through the lantern`, s.id);
      if (rule.where === 'other' && same) fail('join', `${place}: the lantern is only for going from one world to the other`, s.id);
      if (rule.where === 'story' && !(same && s.world === 'story')) fail('join', `${place}: "${j.kind}" lives only inside the story`, s.id);
    }
    if (j.for < rule.length[0] - 1e-6 || j.for > rule.length[1] + 1e-6) (j.why ? note : fail)('join', `${place}: ${j.kind} lasts ${f2(j.for)} s, ${rule.length.join(' to ')} s`, s.id);
    if (!HANDS.includes(j.hand?.split(':')[0]?.trim())) silent.push([place, s.id]);
  });
  if (silent.length) fail('hand', `say what the first shot gives the next (${HANDS.join(', ')}): ${silent.map(([p]) => p).join(', ')}`, silent[0][1]);
  for (const [kind, n] of Object.entries(used)) if (n > JOINS[kind].most) fail('join', `${kind} is used ${n} times, at most ${JOINS[kind].most}`);
  good('joins', Object.entries(used).map(([k, n]) => `${n} ${k}`).join(', '));

  // The eye over every cut.
  const eyes = new Map(survey.map((x) => [x.id, x]));
  let measured = 0;
  const blind = [];
  shots.slice(0, -1).forEach((s, i) => {
    const next = shots[i + 1];
    if (s.join?.for || next.world === 'card') return;
    const a = eyes.get(s.id)?.eye.out;
    const b = eyes.get(next.id)?.eye.in;
    if (!a || !b) return blind.push(`${s.id} > ${next.id}`);
    measured++;
    const jump = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (jump > L.eye.jump) (s.join?.hand?.startsWith('look') || s.join?.why ? note : fail)('eye', `${s.id} > ${next.id}: the eye jumps ${jump.toFixed(0)} px, from ${a} to ${b}, at most ${L.eye.jump}`, s.id);
  });
  if (blind.length && survey.length) note('eye', `not measured, because a shot has no eye: ${blind.join(', ')}`);
  if (survey.length) good('eye', `${measured} cuts measured`);

  // Words.
  if (cues.length && cues[0].start > L.words.firstGood && cues[0].start <= L.words.first) note('first word', `the first word comes at ${at(cues[0].start)}, ${L.words.firstGood} s would hold more viewers`);
  if (cues.length && cues[0].start > L.words.first) fail('first word', `the first word comes at ${at(cues[0].start)}, by ${L.words.first} s it should be there`);
  const quick = [];
  for (const c of captions) {
    const len = c.until - c.from;
    const cps = c.text.replace(/\s+/g, ' ').length / len;
    if (cps > L.words.cpsMax) fail('caption', `"${c.text}" needs ${cps.toFixed(0)} letters a second, at most ${L.words.cpsMax}`);
    else if (cps > L.words.cps) quick.push([cps, c.text]);
    if (len < (/\s/.test(c.text) ? L.words.cardMin : L.words.wordMin)) fail('caption', `"${c.text}" is there for ${f2(len)} s only`);
    if (len > L.words.cardMax) note('caption', `"${c.text}" stands for ${f2(len)} s`);
  }
  if (quick.length) note('caption', `${quick.length} of ${captions.length} cards are quick to read, the quickest "${quick.sort((a, b) => b[0] - a[0])[0][1]}" with ${quick[0][0].toFixed(0)} letters a second`);
  // Heads must stay out of the band where captions are written (first line 424, second 496).
  const clash = new Map();
  for (const { id, heads } of survey) {
    for (const h of heads) {
      const card = captions.find((c) => h.t >= c.from && h.t < c.until);
      if (!card) continue;
      const bottom = card.text.length > 22 ? 512 : 478;
      const top = h.y - h.r;
      if (top < bottom + L.words.faceGap && top + h.r * 2 > 370 && h.x > 120 && h.x < 960) {
        const by = bottom + L.words.faceGap - top;
        if (by > (clash.get(`${id}/${h.name}`)?.by ?? 0)) clash.set(`${id}/${h.name}`, { id, name: h.name, t: h.t, by });
      }
    }
  }
  for (const c of clash.values()) fail('caption', `"${c.id}": the caption touches the head of ${c.name} at ${at(c.t)}`, c.id);
  if (captions.length) good('captions', `${captions.length} cards`);

  // Cuts and speech.
  shots.slice(1).forEach((next, i) => {
    const s = shots[i];
    if (s.join?.for) return;
    const t = next.start;
    const inside = words.find((w) => t > w.from + 0.02 && t < w.to - 0.02);
    if (inside) return fail('cut', `${s.id} > ${next.id}: the cut falls inside the word "${inside.word}"`, s.id);
    const lastWord = words.filter((w) => w.to <= t + 0.02).at(-1);
    const running = cues.find((c) => t > c.start + 0.02 && t < c.start + c.dur - 0.02);
    if (!running && lastWord && t - lastWord.to < L.cut.afterWord) note('cut', `${s.id} > ${next.id}: only ${f2(t - lastWord.to)} s after "${lastWord.word}"`, s.id);
  });

  // Breaths: silences of the voice, the two passages apart.
  const edges = [0, ...cues.flatMap((c) => [c.start, c.start + c.dur]), film.at(-1).stop];
  const quiet = [];
  for (let i = 0; i < edges.length; i += 2) if (edges[i + 1] - edges[i] >= L.breath.is) quiet.push([edges[i], edges[i + 1]]);
  const passages = shots.filter((s) => over(s)).map((s) => [s.stop, s.stop + over(s)]);
  const breaths = quiet.filter(([a, b]) => a > 0 && !passages.some(([p, q]) => a < q && b > p));
  if (breaths.length < L.breath.min) note('breath', `no pause of ${L.breath.is} s or more for the picture alone`);
  else if (breaths.length > L.breath.max) note('breath', `${breaths.length} long pauses, at most ${L.breath.max}`);
  else good('breath', breaths.map(([a, b]) => `${f2(b - a)} s at ${at(a)}`).join(', '));
  for (const [a, b] of quiet) if (b - a > L.breath.longest + (passages.some(([p, q]) => a < q && b > p) ? 2.6 : 0)) note('breath', `nobody speaks for ${f2(b - a)} s from ${at(a)}`);

  // Sound: there is always air in the room.
  const beds = sounds.filter((s) => s.bed);
  const recited = cues.filter((c) => c.recited).map((c) => [c.start, c.start + c.dur]);
  for (const [a, b] of recited) {
    const under = sounds.find((s) => (s.bed ? s.at < b && s.until + 0.7 > a : s.at > a - 0.8 && s.at < b));
    if (under) fail('recited', `"${under.name}" sounds with the words recited at ${at(a)}. Nothing may be heard under them`);
    else note('recited', `the words at ${at(a)} are recited in Arabic: only a person may record them, and the reviewer checks them first`);
  }
  for (let t = 0.1; t < duration - 0.1; t += 0.25) {
    if (recited.some(([a, b]) => t > a - 1 && t < b + 1)) continue;
    if (!beds.some((b) => b.at <= t && b.until >= t)) {
      fail('sound', `no background sound at ${at(t)}`);
      break;
    }
  }
  // One place, at most two sounds of it; places overlap only while one hands over to the next.
  for (let t = 0; t < duration; t += 0.25) {
    const now = new Set(beds.filter((b) => b.at + 0.8 <= t && b.until - 0.8 >= t).map((b) => b.name));
    if (now.size > L.sound.beds && !passages.some(([p, q]) => t > p - 1 && t < q + 1)) {
      note('sound', `${[...now].join(', ')} sound together at ${at(t)}, at most ${L.sound.beds} backgrounds`);
      break;
    }
  }
  const hits = sounds.filter((s) => !s.bed).sort((a, b) => a.at - b.at);
  hits.forEach((h) => {
    const near = hits.filter((x) => Math.abs(x.at - h.at) < 0.25);
    if (near.length > L.sound.together && near[0] === h) note('sound', `${near.map((x) => x.name).join(', ')} come together at ${at(h.at)}`);
  });
  good('sound', `${hits.length} effects over ${new Set(beds.map((b) => b.name)).size} backgrounds, ${hits.filter((h) => h.side || h.pan).length} of them heard from where they are seen`);

  // The first time a prophet is named, the blessing is said with the name.
  const first = (sheet.lines ?? []).find((l) => /\bprophet\b/i.test(l.text));
  if (first && !/peace (and blessings )?be upon him|ﷺ/i.test(first.text)) fail('blessing', `line ${first.id} names a prophet for the first time without "peace be upon him"`);

  // Two clocks, the reference, and what the reviewer must read.
  for (const s of film) {
    if (s.world === 'story' && !s.twos) note('clock', `"${s.id}" is in the story world but not on twos`, s.id);
    if (s.world === 'home' && s.twos) note('clock', `"${s.id}" is at home but on twos`, s.id);
    if (s.world === 'story' && !s.source) fail('source', `"${s.id}" shows no reference`, s.id);
    const named = s.say.map(({ id }) => sheet.lines?.find((l) => l.id === id)).filter((l) => l && NAMED.test(l.text));
    if (named.length && !s.sacred) fail('sacred', `"${s.id}" names ${named.map((l) => l.text.match(NAMED)[0]).join(', ')}: write sacred: 'what the picture shows'`, s.id);
    if (s.sacred && s.world === 'story') {
      const heard = (sheet.sounds ?? []).filter((x) => PRESENCE.includes(x.name) && x.at < s.stop && (x.until ?? x.at + 0.3) > s.start && x.shot === s.id);
      if (heard.length) fail('presence', `"${s.id}" plays ${[...new Set(heard.map((x) => x.name))].join(', ')}: by ear it could be a prophet moving. Use a sound of nature, or rumble for a far army`, s.id);
    }
    if (s.sacred) note('reviewer', `"${s.id}": ${s.sacred}`, s.id);
  }
  return out;
}
