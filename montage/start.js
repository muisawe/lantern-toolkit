// The first and the last line of every cut sheet.
//
//   const film = await start('my-film');
//   film.shot(...).cut(...)...
//   finish(film);

import { player } from '/engine/player.js';
import { safeGuide } from '/engine/captions.js';
import { Film } from './film.js';

const read = (file) => fetch(file).then((r) => (r.ok ? r.json() : null));

// voices: the folder in audio/ when it is not called like the film.
export async function start(name, { voices = name, ...options } = {}) {
  const [lines, timing, words, lips] = await Promise.all(['./lines.json', './timing.json', './words.json', './lips.json'].map(read));
  if (!lines) throw new Error('lines.json is missing');
  await document.fonts.load('800 60px Nunito');
  const film = new Film({ gl: document.getElementById('gl'), svg: document.getElementById('stage'), lines, timing: timing ?? {}, words: words ?? {}, lips: lips ?? {}, ...options });
  film.voices = voices;
  return film;
}

export function finish(film) {
  film.build();
  window.__duration = film.duration;
  window.__cues = film.cues;
  window.__sheet = film.sheet();
  window.__seek = (t) => film.seek(t);
  window.__film = film;
  player({ duration: film.duration, seek: window.__seek, cues: film.cues, audioUrl: (id) => `/audio/${film.voices}/vo/${id}.wav`, guide: safeGuide(film.overlay) });
  window.__ready = true;
}
