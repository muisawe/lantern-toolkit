// Preview controls: play, scrub, safe-area guide, and the voice lines in sync.
// In export mode (?render=1) there are no controls and nothing plays by itself.

import { W, H, FPS } from './stage.js';

export function player({ duration, seek, cues = [], audioUrl, guide }) {
  const params = new URLSearchParams(location.search);
  const start = Number(params.get('t') || 0);
  if (guide && params.get('guide') === '1') guide.show(true);

  if (params.has('render')) {
    document.documentElement.classList.add('render');
    seek(start);
    return;
  }

  const frame = document.getElementById('frame');
  const ui = document.getElementById('ui');
  ui.innerHTML = `
    <button id="play" title="Play or pause (space)">▶</button>
    <input id="scrub" type="range" min="0" max="${duration}" step="${1 / FPS}" value="0">
    <span id="time"></span>
    <label><input id="guideToggle" type="checkbox"> Safe area</label>`;
  const playButton = ui.querySelector('#play');
  const scrub = ui.querySelector('#scrub');
  const time = ui.querySelector('#time');
  const guideToggle = ui.querySelector('#guideToggle');
  guideToggle.checked = params.get('guide') === '1';

  const voices = cues.map((cue) => {
    const audio = audioUrl ? new Audio(audioUrl(cue.id)) : null;
    if (audio) audio.preload = 'auto';
    return { ...cue, audio };
  });

  let t = 0;
  let playing = false;
  let last = 0;

  function fit() {
    const scale = Math.min((innerHeight - 56) / H, innerWidth / W);
    frame.style.transform = `scale(${scale}) translateX(-50%)`;
  }

  function show(value) {
    t = Math.max(0, Math.min(duration, value));
    seek(Math.round(t * FPS) / FPS);
    scrub.value = t;
    time.textContent = `${t.toFixed(2)} / ${duration.toFixed(2)} s`;
  }

  function syncAudio() {
    for (const voice of voices) {
      if (!voice.audio) continue;
      const inside = playing && t >= voice.start && t < voice.start + voice.dur;
      if (inside && voice.audio.paused) {
        voice.audio.currentTime = t - voice.start;
        voice.audio.play().catch(() => {});
      } else if (!inside && !voice.audio.paused) {
        voice.audio.pause();
      }
    }
  }

  function tick(now) {
    if (!playing) return;
    show(t + (now - last) / 1000);
    last = now;
    syncAudio();
    if (t >= duration) setPlaying(false);
    else requestAnimationFrame(tick);
  }

  function setPlaying(on) {
    playing = on;
    playButton.textContent = on ? '❚❚' : '▶';
    if (on) {
      if (t >= duration) show(0);
      last = performance.now();
      requestAnimationFrame(tick);
    }
    syncAudio();
  }

  playButton.addEventListener('click', () => setPlaying(!playing));
  scrub.addEventListener('input', () => {
    setPlaying(false);
    show(Number(scrub.value));
  });
  guideToggle.addEventListener('change', () => guide && guide.show(guideToggle.checked));
  addEventListener('keydown', (event) => {
    if (event.code === 'Space') {
      event.preventDefault();
      setPlaying(!playing);
    }
  });
  addEventListener('resize', fit);

  fit();
  show(start);
}
