// Visual effects for Lantern, as recipes.
//
// A recipe is a pure function of time: at(t, W, H) returns the list of pictures to
// draw at that moment. No Math.random, no memory between frames, so the renderer can
// jump to any frame and always gets the same picture. Every effect loops without a
// seam after `dur` seconds, and nothing flashes: no brightness jumps faster than 1 s.
//
// One entry of the list:
//   [sprite, x, y, width, height, turn, opacity, colour, add]
//   x, y = middle of the picture · turn in radians · add = true lights up what is behind
//
// Works as a plain <script> (globalThis.LanternFX) and as  import '/assets/vfx/recipes.js'.
// To use one in a Three.js shot: assets/vfx/three-layer.js

(function (root) {
  const TAU = Math.PI * 2;
  // Repeatable chance: the same i and k always give the same number from 0 to 1.
  const h = (i, k = 0) => {
    let x = Math.imul(i + 1, 374761393) ^ Math.imul(k + 1, 668265263);
    x = Math.imul(x ^ (x >>> 13), 1274126177);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  };
  const wrap = (u) => u - Math.floor(u);
  const mix = (a, b, u) => a + (b - a) * u;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v) => { const u = clamp((v - a) / (b - a)); return u * u * (3 - 2 * u); };
  const bell = (u, p = 0.8) => Math.pow(Math.sin(Math.PI * clamp(u)), p); // in, stay, out
  const wave = (t, dur, n, shift = 0) => Math.sin(TAU * ((t / dur) * n + shift)); // n whole turns per loop
  const many = (n, make) => { const out = []; for (let i = 0; i < n; i++) { const d = make(i); if (d) out.push(d); } return out; };

  const KENNEY = 'sprites/kenney/';
  const OURS = 'sprites/ours/';
  const SPRITES = {
    glow: KENNEY + 'circle_05.png',
    puff1: KENNEY + 'smoke_04.png', puff2: KENNEY + 'smoke_05.png', puff3: KENNEY + 'smoke_07.png', puff4: KENNEY + 'smoke_08.png',
    grit1: KENNEY + 'dirt_01.png', grit2: KENNEY + 'dirt_02.png', grit3: KENNEY + 'dirt_03.png',
    flame1: KENNEY + 'flame_05.png', flame2: KENNEY + 'flame_06.png',
    dot: OURS + 'dot.svg', rain: OURS + 'rain.svg', streak: OURS + 'streak.svg', ring: OURS + 'ring.svg', bubble: OURS + 'bubble.svg', drop: OURS + 'drop.svg',
    straw: OURS + 'straw.svg', leaf: OURS + 'leaf.svg', shaft: OURS + 'shaft.svg', pattern: OURS + 'lantern-light.svg',
    disc: OURS + 'disc.svg', halo: OURS + 'halo.svg', grain: OURS + 'grain.svg', feather: OURS + 'feather.svg', web: OURS + 'web.svg',
   
   
    birdUp: OURS + 'bird-up.svg', birdMid: OURS + 'bird-mid.svg', birdDown: OURS + 'bird-down.svg',
  };
  const C = { flame: '#FFD98A', amber: '#F5B041', deep: '#E07A18', cream: '#FFF1D0', sand: '#E3C28B', dust: '#D9B27C', dustDeep: '#B98A56', water: '#CFE9EC', sea: '#7FB7BE', night: '#1A1C3E', soot: '#17131F', olive: '#5E7D4A', straw: '#E8C877', stone: '#8A6A52', bird: '#3B3350' };

  const mixHex = (a, b, u) => '#' + [1, 3, 5].map((k) => Math.round(mix(parseInt(a.slice(k, k + 2), 16), parseInt(b.slice(k, k + 2), 16), clamp(u))).toString(16).padStart(2, '0')).join('');
  const DEW = [[0.539,0.401],[0.603,0.483],[0.549,0.599],[0.431,0.574],[0.389,0.479],[0.472,0.405],[0.646,0.41],[0.626,0.581],[0.501,0.669],[0.358,0.557],[0.397,0.371],[0.577,0.301],[0.707,0.467],[0.599,0.698],[0.361,0.648],[0.277,0.459],[0.444,0.31],[0.743,0.35],[0.709,0.635],[0.501,0.782],[0.264,0.595],[0.329,0.285],[0.616,0.202],[0.81,0.45],[0.648,0.797],[0.292,0.722],[0.166,0.438],[0.416,0.214],[0.841,0.29],[0.793,0.689],[0.502,0.895],[0.169,0.633],[0.261,0.199],[0.655,0.102],[0.914,0.433],[0.698,0.896],[0.223,0.796],[0.054,0.417],[0.387,0.119]]; // where the drops sit on web.svg

  // Slow rolling puffs that travel sideways, for dust, mist and dark wind.
  const roll = (t, W, H, { n, dur, y, spread, size, drift = 1, colour, alpha, seed = 0, turns = 0.25, rise = 0 }) =>
    many(n, (i) => {
      const u = wrap(t / dur + h(i, seed + 1));
      const s = W * size * mix(0.7, 1.35, h(i, seed + 2));
      const x = drift === 0 ? W * h(i, seed + 3) + W * 0.05 * Math.sin(TAU * (u + h(i, seed))) : mix(-s * 0.6, W + s * 0.6, drift > 0 ? u : 1 - u);
      const yy = H * (y + spread * (h(i, seed + 4) - 0.5)) - H * rise * u;
      return [['puff1', 'puff2', 'puff3', 'puff4'][i % 4], x, yy, s * mix(0.85, 1.1, u), s * 0.72, TAU * (h(i, seed + 5) + turns * u * (i % 2 ? 1 : -1)), alpha * bell(u, 0.6) * mix(0.6, 1, h(i, seed + 6)), Array.isArray(colour) ? colour[i % colour.length] : colour, false];
    });

  const FX = [
    {
      id: 'lantern-glow', ar: 'وهج الفانوس', dur: 6, sky: ['#2B2D5B', '#5A3B5C', '#B5654A'], ground: '#8C4A38', lantern: true,
      at(t, W, H) {
        const b = 1 + 0.035 * wave(t, 6, 2) + 0.02 * wave(t, 6, 5, 0.3);
        const [x, y] = [W * 0.5, H * 0.63];
        return [['glow', x, y, W * 2.3 * b, W * 2.3 * b, 0, 0.4, C.deep, true], ['glow', x, y, W * 1.15 * b, W * 1.15 * b, 0, 0.62, C.amber, true], ['glow', x, y, W * 0.4 * b, W * 0.4 * b, 0, 0.75, C.cream, true]];
      },
    },
    {
      id: 'lantern-pattern', ar: 'نقوش الفانوس على الجدار', dur: 16, sky: ['#2B2D5B', '#6A4560', '#A95F4C'], ground: '#8C4A38', lantern: true,
      at(t, W, H) {
        const turn = (TAU / 8) * (t / 16); // one eighth of a turn brings the pattern back onto itself
        const [x, y] = [W * 0.5, H * 0.5];
        return [['pattern', x, y, W * 2.1, W * 2.1, turn, 0.55 + 0.05 * wave(t, 16, 4), C.amber, true], ['pattern', x, y, W * 1.25, W * 1.25, -turn, 0.3, C.cream, true], ['glow', x, H * 0.63, W * 0.8, W * 0.8, 0, 0.5, C.amber, true]];
      },
    },
    {
      id: 'lantern-flame', ar: 'لهب الفانوس', dur: 4, sky: ['#241B33', '#3A2436', '#5A3038'],
      at(t, W, H) {
        const [x, y] = [W * 0.5, H * 0.56];
        const s = W * 0.62;
        const sway = 0.05 * wave(t, 4, 2) + 0.03 * wave(t, 4, 5, 0.2);
        const tall = 1 + 0.05 * wave(t, 4, 3, 0.1) + 0.03 * wave(t, 4, 7, 0.6);
        return [['glow', x, y, s * 2.4, s * 2.4, 0, 0.42 + 0.03 * wave(t, 4, 2), C.deep, true], ['flame1', x, y - s * 0.1 * tall, s, s * 1.35 * tall, sway, 0.75, C.amber, true], ['flame2', x, y - s * 0.02, s * 0.7, s * 0.95 * tall, -sway * 0.8, 0.8, C.flame, true], ['glow', x, y + s * 0.26, s * 0.5, s * 0.42, 0, 0.6, C.cream, true]];
      },
    },
    {
      id: 'dust-motes', ar: 'ذرّات في الضوء', dur: 14, sky: ['#4A3550', '#A9614C', '#E0A070'],
      at: (t, W, H) => many(46, (i) => {
        const u = wrap(t / 14 + h(i, 1));
        const s = W * mix(0.008, 0.03, h(i, 2) ** 2);
        return ['dot', W * h(i, 3) + W * 0.05 * Math.sin(TAU * (u + h(i, 4))), H * wrap(h(i, 5) - 0.16 * u) , s, s, 0, 0.75 * bell(u) * mix(0.35, 1, h(i, 6)), C.cream, true];
      }),
    },
    {
      id: 'dust-settle', ar: 'غبار ينقشع', dur: 10, sky: ['#7FB7BE', '#E5D9B6', '#F0D9A8'], ground: '#D8B27A', horizon: 0.62,
      at: (t, W, H) => many(22, (i) => {
        const k = clamp(t / 10);
        // Clears during the first eight seconds; the last two bring it back for the loop.
        const back = smooth(0.86, 1, k);
        const go = k * (1 - back);
        const s = W * mix(0.5, 1, h(i, 1)) * (1 + 0.35 * go);
        return [`puff${(i % 4) + 1}`, W * h(i, 2) + W * 0.12 * go * (i % 2 ? 1 : -1), H * (0.42 + 0.26 * h(i, 3) + 0.06 * go), s, s * 0.7, TAU * h(i, 4), 0.5 * (1 - smooth(0.05, 0.78, k) + back), i % 2 ? C.dust : '#EACB98', false];
      }),
    },
    {
      id: 'sand-wind', ar: 'رمل تحمله الريح', dur: 6, sky: ['#9CC5C6', '#EBD9B0', '#F0CF96'], ground: '#E0BA7E', horizon: 0.55,
      at: (t, W, H) => [
        ...many(34, (i) => { const n = 1 + (i % 3); const u = wrap((t / 6) * n + h(i, 1)); const y = 0.58 + 0.38 * h(i, 2); const near = (y - 0.55) / 0.45; return ['streak', W * mix(-0.4, 1.4, u), H * (y - 0.02 * Math.sin(TAU * u)), W * mix(0.3, 0.75, near), W * mix(0.012, 0.034, near), 0.02 * Math.sin(TAU * (u + h(i, 3))), 0.8 * bell(u), '#FFF3D6', false]; }),
        ...roll(t, W, H, { n: 6, dur: 6, y: 0.7, spread: 0.2, size: 0.9, colour: '#FBE7BE', alpha: 0.3, seed: 5 }),
      ],
    },
    {
      id: 'sun-shafts', ar: 'أشعة الشمس', dur: 16, sky: ['#5B4A55', '#8E6E5E', '#C79B6B'],
      at: (t, W, H) => [
        ...many(6, (i) => ['shaft', W * (0.02 + 0.19 * i) + W * 0.05 * wave(t, 16, 1, h(i, 1)), H * 0.42, W * mix(0.3, 0.55, h(i, 2)), H * 1.15, 0.42, 0.2 + 0.09 * wave(t, 16, 1 + (i % 2), h(i, 3)), C.flame, true]),
        ...many(24, (i) => { const u = wrap(t / 16 + h(i, 5)); const s = W * mix(0.008, 0.02, h(i, 6)); return ['dot', W * h(i, 7) + W * 0.04 * Math.sin(TAU * u), H * wrap(h(i, 8) - 0.12 * u), s, s, 0, 0.6 * bell(u), C.cream, true]; }),
      ],
    },
    {
      id: 'sunrise-light', ar: 'نور الشروق', dur: 12, sky: ['#6F88A8', '#E2A87E', '#F6CF8E'], ground: '#A9713F', horizon: 0.7,
      at(t, W, H) {
        const k = 0.5 - 0.5 * Math.cos((TAU * t) / 12);
        const [x, y] = [W * 0.5, H * mix(0.74, 0.66, k)];
        return [['glow', x, y, W * mix(2, 3.4, k), W * mix(2, 3.4, k), 0, mix(0.25, 0.5, k), C.amber, true], ['glow', x, y, W * mix(0.9, 1.5, k), W * mix(0.9, 1.5, k), 0, mix(0.4, 0.75, k), C.flame, true], ['glow', x, y, W * 0.42, W * 0.42, 0, mix(0.6, 0.95, k), C.cream, true]];
      },
    },
    {
      id: 'rain', ar: 'مطر', dur: 3, sky: ['#3C4660', '#5E6C80', '#7C8790'], ground: '#4C5A66', horizon: 0.76,
      at: (t, W, H) => [
        ...many(84, (i) => { const near = i % 3; const u = wrap((t / 3) * (2 + near) + h(i, 1)); const len = H * [0.07, 0.11, 0.17][near]; const x = W * mix(-0.1, 1.2, h(i, 2)) - W * 0.1 * u; return ['rain', x, H * mix(-0.15, 1.1, u), W * [0.012, 0.018, 0.028][near], len, 0.09, [0.35, 0.45, 0.5][near], C.water, false]; }),
        ...many(16, (i) => { const u = wrap(t / 1.5 + h(i, 4)); const y = 0.78 + 0.2 * h(i, 5); return ['ring', W * h(i, 6), H * y, W * 0.16 * u * y, W * 0.05 * u * y, 0, 0.6 * (1 - u), C.water, false]; }),
      ],
    },
    {
      id: 'spring-burst', ar: 'تفجّر العيون', dur: 3, sky: ['#4B5A72', '#6F7F8E', '#8B9599'], ground: '#5E5346', horizon: 0.72,
      at: (t, W, H) => [
        ...many(9, (i) => { const u = wrap(t / 3 * 2 + i / 9); const s = W * mix(0.22, 0.5, u); return [`puff${(i % 4) + 1}`, W * (0.5 + 0.08 * (h(i, 9) - 0.5)), H * mix(0.76, 0.48, u), s, s, TAU * h(i, 8), 0.5 * (1 - u) * smooth(0, 0.12, u), C.water, false]; }),
        ...many(54, (i) => { const u = wrap(t / 3 * (1 + (i % 2)) + h(i, 1)); const side = (h(i, 2) - 0.5) * 2; const up = mix(0.28, 0.46, h(i, 3)); const x = W * (0.5 + side * 0.4 * u); const y = H * (0.77 - up * 4 * u * (1 - u) * 0.95); const s = W * mix(0.018, 0.05, h(i, 4)); return ['drop', x, y, s, s * 1.5, Math.atan2(side * 0.4, up * 4 * (1 - 2 * u)) , 0.85 * bell(u, 0.4), C.water, false]; }),
      ],
    },
    {
      id: 'ripples', ar: 'دوائر الماء', dur: 6, sky: ['#2F5560', '#4E8790', '#7FB7BE'],
      at: (t, W, H) => many(10, (i) => { const u = wrap(t / 6 + i / 10); const c = i % 2; const s = W * mix(0.08, 1.0, u); return ['ring', W * (c ? 0.62 : 0.4), H * (c ? 0.62 : 0.45), s, s * 0.38, 0, 0.75 * (1 - u) * smooth(0, 0.08, u), C.water, false]; }),
    },
    {
      id: 'splash', ar: 'رشّة ماء', dur: 2.5, sky: ['#5B7F86', '#8FBBBD', '#C9D9C6'],
      at: (t, W, H) => { const u = clamp(t / 1.1); const y0 = H * 0.66; return [
        ...many(26, (i) => { const v = clamp(u * mix(1, 1.35, h(i, 5))); if (v <= 0 || v >= 1) return null; const side = (h(i, 1) - 0.5) * 2; const up = mix(0.12, 0.32, h(i, 2)); const s = W * mix(0.025, 0.06, h(i, 3)); return ['drop', W * (0.5 + side * 0.32 * v), y0 - H * up * 4 * v * (1 - v), s, s * 1.4, Math.atan2(side * 0.32, up * 4 * (1 - 2 * v)), 0.95 * (1 - v ** 3), '#F2FBFB', false]; }),
        ...many(3, (i) => { const v = clamp((t - 0.15 * i) / 2); if (v <= 0 || v >= 1) return null; return ['ring', W * 0.5, y0, W * 0.9 * Math.sqrt(v), W * 0.28 * Math.sqrt(v), 0, 0.8 * (1 - v), '#F2FBFB', false]; }),
      ]; },
    },
    {
      id: 'bubbles', ar: 'فقاعات', dur: 9, sky: ['#1D3A55', '#12263F', '#0C1730'],
      at: (t, W, H) => many(22, (i) => { const u = wrap(t / 9 * (1 + (i % 2)) + h(i, 1)); const s = W * mix(0.02, 0.085, h(i, 2) ** 2); return ['bubble', W * (0.12 + 0.76 * h(i, 3)) + W * 0.03 * Math.sin(TAU * (2 * u + h(i, 4))), H * mix(1.08, -0.08, u), s * (1 + 0.25 * u), s * (1 + 0.25 * u), 0, 0.7 * smooth(0, 0.1, u) * (1 - smooth(0.85, 1, u)), C.water, false]; }),
    },
    {
      id: 'deep-light', ar: 'ضوء الأعماق', dur: 14, sky: ['#2C6478', '#163A55', '#0B1630'],
      at: (t, W, H) => [
        ...many(7, (i) => ['shaft', W * (0.06 + 0.15 * i) + W * 0.06 * wave(t, 14, 1, h(i, 1)), H * 0.3, W * mix(0.18, 0.4, h(i, 2)), H * 0.95, mix(-0.22, 0.22, i / 6), 0.15 + 0.08 * wave(t, 14, 1 + (i % 3), h(i, 3)), C.sea, true]),
        ...many(26, (i) => { const u = wrap(t / 14 + h(i, 5)); const s = W * mix(0.006, 0.016, h(i, 6)); return ['dot', W * wrap(h(i, 7) + 0.08 * u), H * wrap(h(i, 8) + 0.1 * u), s, s, 0, 0.45 * bell(u), C.water, false]; }),
      ],
    },
    {
      id: 'mist', ar: 'ضباب', dur: 24, sky: ['#28345A', '#4F6486', '#8FA6B4'], ground: '#33506A', horizon: 0.66,
      at: (t, W, H) => [...roll(t, W, H, { n: 9, dur: 24, y: 0.62, spread: 0.12, size: 1.15, colour: '#DCE6EA', alpha: 0.24, seed: 40 }), ...roll(t, W, H, { n: 7, dur: 24, y: 0.78, spread: 0.16, size: 1.3, drift: -1, colour: '#C7D6DE', alpha: 0.2, seed: 50 })],
    },
    {
      id: 'straw-wind', ar: 'قشّ وأوراق في الريح', dur: 8, sky: ['#9CC5C6', '#E9DDB6', '#F0D29A'], ground: '#D3A968', horizon: 0.6,
      at: (t, W, H) => many(26, (i) => { const u = wrap(t / 8 * (1 + (i % 2)) + h(i, 1)); const y = 0.5 + 0.44 * h(i, 2); const near = (y - 0.45) / 0.5; const hop = Math.abs(Math.sin(TAU * (1.5 * u + h(i, 3)))); const leaf = i % 9 === 4; const s = W * mix(0.06, 0.17, near) * (leaf ? 0.6 : 1); return [leaf ? 'leaf' : 'straw', W * mix(-0.2, 1.2, u), H * (y - 0.07 * hop), s, leaf ? s * 1.3 : s * 0.17, TAU * ((leaf ? 2 : 1) * u + h(i, 4)), 0.95 * smooth(0, 0.08, u) * (1 - smooth(0.92, 1, u)), leaf ? C.olive : i % 3 ? '#FFEFB8' : '#B5853A', false]; }),
    },
    {
      id: 'bird-flock', ar: 'سرب طيور', dur: 12, sky: ['#7FB7BE', '#CFE0D2', '#F3E0B5'],
      at: (t, W, H) => many(30, (i) => { const row = i % 5; const u = wrap(t / 12 + h(i, 1) * 0.35 + row * 0.13); const far = mix(0.55, 1.1, h(i, 2)); const s = W * 0.085 * far; const beat = wrap(t * (24 / 12) + h(i, 3)); const pose = ['birdUp', 'birdMid', 'birdDown', 'birdMid'][Math.floor(beat * 4)]; return [pose, W * mix(-0.15, 1.15, u), H * (0.2 + 0.1 * row + 0.05 * h(i, 4) + 0.012 * Math.sin(TAU * (u * 2 + h(i, 5))) - 0.06 * u), s, s * 0.75, -0.06, 0.92 * smooth(0, 0.06, u) * (1 - smooth(0.94, 1, u)), C.bird, false]; }),
    },
    {
      id: 'night-stars', ar: 'نجوم الليل', dur: 20, sky: ['#141733', '#20234A', '#383A66'], ground: '#1A1B33', horizon: 0.82,
      at: (t, W, H) => many(80, (i) => { const s = W * mix(0.006, 0.022, h(i, 1) ** 3); return ['dot', W * h(i, 2), H * 0.8 * h(i, 3) ** 1.2, s * 1.6, s * 1.6, 0, mix(0.35, 0.95, h(i, 4)) * (0.88 + 0.12 * wave(t, 20, 1 + (i % 4), h(i, 5))), i % 5 ? '#FFF6DF' : '#CFE0FF', true]; }),
    },
    {
      id: 'eclipse', ar: 'كسوف الشمس', dur: 20, sky: ['#7FB7BE', '#BFD6C9', '#F0DDB0'], ground: '#C9A46C', horizon: 0.8,
      at(t, W, H) {
        const off = t < 10 ? 1 - smooth(1, 9, t) : smooth(11, 19, t); // 1 = sun is free, 0 = covered
        const dir = t < 10 ? 1 : -1, cover = 1 - off, dim = smooth(0.35, 1, cover);
        const [x, y, d] = [W * 0.5, H * 0.34, W * 0.46];
        return [
          ['disc', x, y, H * 3, H * 3, 0, 0.72 * dim, '#232A4E', false],
          ['glow', x, y, d * mix(3.6, 2.3, dim), d * mix(3.6, 2.3, dim), 0, mix(0.6, 0.42, dim), C.amber, true],
          ['disc', x, y, d, d, 0, 1, '#FFE9B4', false],
          ['disc', x + dir * d * 1.12 * off, y - d * 0.16 * off, d * 0.965, d * 0.965, 0, smooth(0, 0.06, cover), mixHex('#8FBDBE', '#232A4E', smooth(0.1, 0.9, cover)), false],
          ['halo', x, y, d * 1.16, d * 1.16, 0, 0.95 * smooth(0.94, 1, cover), '#FFF4D6', true],
        ];
      },
    },
    {
      id: 'cloud-grow', ar: 'غيمة تكبر', dur: 16, sky: ['#5FA3C4', '#9CCAD2', '#E9DDB6'], ground: '#A98A62', horizon: 0.72,
      at: (t, W, H) => many(34, (i) => {
        const k = smooth(0.4, 12.5, t), out = 1 - smooth(14.2, 15.9, t), late = i / 34;
        const on = smooth(late * 0.72, late * 0.72 + 0.2, k);
        const a = TAU * h(i, 1), far = Math.sqrt(h(i, 2)) * mix(0.07, 0.72, k);
        const s = W * mix(0.24, 0.95, k) * mix(0.6, 1.15, h(i, 3));
        return [`puff${(i % 4) + 1}`, W * (0.5 + far * Math.cos(a)), H * (mix(0.66, 0.27, k) + 0.34 * far * Math.sin(a) * 0.9), s, s * 0.72, TAU * (h(i, 4) + 0.03 * Math.sin(TAU * t / 16)), 0.85 * on * out, h(i, 5) > 0.45 ? '#FFFFFF' : mixHex('#E8EEF0', '#9FB0BC', k), false];
      }),
    },
    {
      id: 'torches-far', ar: 'مشاعل بعيدة', dur: 16, sky: ['#171A38', '#262850', '#3D3558'], ground: '#1A1B36', horizon: 0.6,
      at: (t, W, H) => many(26, (i) => {
        const y = 0.61 + 0.26 * h(i, 1) ** 1.4, near = (y - 0.58) / 0.3, u = wrap(t / 16 + h(i, 2)), s = W * mix(0.05, 0.13, near);
        const x = W * mix(-0.08, 1.08, i % 2 ? u : 1 - u), yy = H * (y + 0.004 * Math.sin(TAU * (6 * u + h(i, 3)))), a = bell(u, 0.4);
        return [['glow', x, yy, s * 2.2, s * 2.2, 0, 0.4 * a, C.deep, true], ['dot', x, yy, s * 0.42, s * 0.5, 0, 0.95 * a * (0.92 + 0.08 * wave(t, 16, 8 + (i % 5), h(i, 4))), C.flame, true]];
      }).flat(),
    },
    {
      id: 'smoke-line', ar: 'خيط دخان يتلاشى', dur: 12, sky: ['#8FA9C2', '#E3BFA0', '#F6DBA6'], ground: '#8E7A5C', horizon: 0.74,
      at: (t, W, H) => many(30, (i) => { const u = wrap(t / 12 + i / 30); const s = W * mix(0.06, 0.34, u); return [`puff${(i % 4) + 1}`, W * (0.5 + 0.1 * u * Math.sin(TAU * (1.1 * u - t / 12)) + 0.05 * u), H * mix(0.75, 0.2, u), s, s, TAU * (h(i, 1) + 0.2 * u), 0.42 * smooth(0, 0.08, u) * (1 - u) ** 1.2, '#6F6A75', false]; }),
    },
    {
      id: 'steam', ar: 'بخار الطعام والشاي', dur: 8, sky: ['#4A3550', '#8E5648', '#C98A62'], ground: '#7A4334', horizon: 0.76,
      at: (t, W, H) => many(18, (i) => { const u = wrap(t / 8 + i / 18); const lane = (i % 3) - 1; const s = W * mix(0.1, 0.36, u); return [`puff${(i % 4) + 1}`, W * (0.5 + 0.13 * lane + 0.045 * Math.sin(TAU * (0.9 * u + lane * 0.3))), H * mix(0.76, 0.42, u), s, s * 1.15, TAU * (h(i, 1) + 0.15 * u), 0.34 * smooth(0, 0.15, u) * (1 - u), '#FFF4E4', false]; }),
    },
    {
      id: 'water-spread', ar: 'ماء ينبع وينتشر', dur: 12, sky: ['#D9B27C', '#D2A870', '#C79A60'],
      at(t, W, H) {
        const k = smooth(0.3, 8, t), out = 1 - smooth(10.2, 11.9, t), [x, y] = [W * 0.5, H * 0.54];
        return [
          ['disc', x, y, W * mix(0.05, 1.12, k), W * mix(0.03, 0.62, k), 0, 0.55 * out * smooth(0, 0.08, k), '#8A6238', false],
          ['disc', x, y, W * mix(0.02, 0.88, smooth(1.6, 9.2, t)), W * mix(0.01, 0.46, smooth(1.6, 9.2, t)), 0, 0.85 * out * smooth(1.6, 2.6, t), '#9CCBD0', false],
          ...many(8, (i) => { const u = wrap(t / 4 + i / 8), s = W * 0.8 * smooth(1.6, 9.2, t) * u; return ['ring', x, y, s, s * 0.5, 0, 0.7 * out * (1 - u) * smooth(2, 3.4, t) * smooth(0, 0.1, u), '#F2FBFB', false]; }),
          ...many(12, (i) => { const u = wrap(t / 2 + h(i, 1)), s = W * mix(0.02, 0.05, h(i, 2)); return ['bubble', x + W * 0.16 * (h(i, 3) - 0.5), y + W * 0.07 * (h(i, 4) - 0.5) - W * 0.02 * u, s * u + 1, s * u + 1, 0, 0.8 * out * bell(u) * smooth(1.6, 3, t), '#FFFFFF', false]; }),
        ];
      },
    },
    {
      id: 'feather-fall', ar: 'ريشة تهبط', dur: 9, sky: ['#B9CBCB', '#E2D8BE', '#F1DDB2'], ground: '#C6A571', horizon: 0.72,
      at(t, W, H) { const u = clamp(t / 6.6), rest = smooth(0.94, 1, u), sw = Math.sin(TAU * 1.75 * u) * (1 - 0.9 * smooth(0.75, 1, u)); return [['disc', W * 0.5, H * 0.805, W * 0.26 * rest, W * 0.05 * rest, 0, 0.18 * rest * (1 - smooth(8, 8.95, t)), '#5B4632', false], ['feather', W * (0.5 + 0.2 * sw), H * (mix(-0.1, 0.79, u) + 0.018 * sw * sw), W * 0.105, W * 0.315, mix(0.75 * sw + 0.5, 1.45, rest), 1 - smooth(8, 8.95, t), '#FFF8EA', false]]; },
    },
    {
      id: 'window-beam', ar: 'شعاع من نافذة عالية', dur: 16, sky: ['#2A2438', '#3B3040', '#4C3B40'], ground: '#5C4740', horizon: 0.78,
      at(t, W, H) {
        const k = 0.5 - 0.5 * Math.cos(TAU * t / 16);
        return [
          ['shaft', W * 0.5, H * 0.43, W * mix(0.42, 1.15, k), H * 1.02, -0.36, mix(0.5, 0.72, k), '#FFE2A6', true], ['shaft', W * 0.5, H * 0.43, W * mix(0.2, 0.6, k), H * 1.0, -0.36, mix(0.3, 0.42, k), C.cream, true],
          ['glow', W * 0.68, H * 0.86, W * mix(0.5, 1.3, k), W * mix(0.16, 0.36, k), 0, mix(0.4, 0.62, k), C.flame, true],
          ...many(40, (i) => { const u = wrap(t / 16 + h(i, 1)), v = h(i, 2), s = W * mix(0.007, 0.018, h(i, 3)); return ['dot', W * (0.3 + 0.38 * v + mix(0.1, 0.26, k) * (h(i, 4) - 0.5)) + W * 0.02 * Math.sin(TAU * u), H * (0.12 + 0.7 * v - 0.05 * u), s, s, 0, 0.8 * bell(u), C.cream, true]; }),
        ];
      },
    },
    {
      id: 'light-crossing', ar: 'النهار يعبر الجدار', dur: 12, sky: ['#6B5546', '#7B614C', '#866A50'],
      at(t, W, H) { const u = t / 12, a = bell(u, 0.7), warm = mixHex('#FFF0C8', '#FFB36B', smooth(0.5, 1, u)); return many(4, (i) => ['shaft', W * (mix(-0.3, 1.0, u) + 0.17 * i), H * 0.5, W * 0.3, H * 1.3, mix(-0.5, 0.5, u), 0.42 * a * (i % 2 ? 0.7 : 1), warm, true]).concat([['glow', W * mix(0, 1, u), H * 0.55, W * 1.3, H * 0.8, 0, 0.28 * a, warm, true]]); },
    },
    {
      id: 'dew-web', ar: 'شبكة العنكبوت والندى', dur: 10, sky: ['#5E7F7C', '#8FAE8F', '#E8D9A0'],
      at(t, W, H) { const [x, y, s] = [W * 0.5, H * 0.46, W * 0.96], r = 0.012 * wave(t, 10, 2); return [['web', x, y, s, s, r, 0.85, '#F7F4E6', false], ...many(DEW.length, (i) => { const dx = (DEW[i][0] - 0.5) * s, dy = (DEW[i][1] - 0.5) * s, z = W * mix(0.018, 0.034, h(i, 1)), g = 0.6 + 0.4 * wave(t, 10, 1 + (i % 3), h(i, 2)); return [['dot', x + dx * Math.cos(r) - dy * Math.sin(r), y + dx * Math.sin(r) + dy * Math.cos(r), z * (1 + g), z * (1 + g), 0, 0.25 + 0.6 * g, '#FFFFFF', true]]; }).flat()]; },
    },
    {
      id: 'grain-pour', ar: 'قمح ينصبّ', dur: 4, sky: ['#5B4332', '#7A5A3C', '#9A7446'], ground: '#6A4C32', horizon: 0.78,
      at: (t, W, H) => [
        ...many(150, (i) => { const u = wrap(t / 4 * (4 + (i % 2)) + h(i, 1)), s = W * mix(0.022, 0.036, h(i, 2)); const spread = 0.05 + 0.05 * u; return ['grain', W * (0.5 + spread * (h(i, 3) - 0.5) * 2), H * mix(-0.05, 0.75, u * u * 0.55 + u * 0.45), s, s * 0.52, 1.2 + 1.6 * (h(i, 4) - 0.5) + 2 * u, 0.95 * (1 - smooth(0.95, 1, u)), i % 3 ? '#F2C869' : '#D79A3C', false]; }),
        ...many(90, (i) => { const u = h(i, 6), side = (h(i, 5) - 0.5) * 2, s = W * mix(0.026, 0.04, h(i, 7)); return ['grain', W * (0.5 + 0.33 * side), H * (0.79 - 0.075 * (1 - Math.abs(side)) * (0.3 + 0.7 * u)), s, s * 0.52, TAU * h(i, 8), 1, i % 3 ? '#EFC05C' : '#C98B34', false]; }),
      ],
    },
    {
      id: 'drop-fall', ar: 'قطرة تسقط', dur: 6, sky: ['#3A4650', '#4F6A72', '#6F979B'],
      at(t, W, H) { const hang = smooth(0.2, 2.4, t), f = clamp((t - 2.6) / 0.55), y = H * mix(0.2, 0.7, f * f), s = W * 0.085 * hang; return [...(f < 1 ? [['drop', W * 0.5, y + s * 0.3 * hang * (f > 0 ? 1 : 0.6), s * (1 - 0.18 * bell(f)), s * 1.5, 0, 0.95 * smooth(0.2, 0.8, t), '#E9F7F8', false]] : []), ...many(3, (i) => { const v = clamp((t - 3.15 - 0.28 * i) / 2.2); return v > 0 && v < 1 ? ['ring', W * 0.5, H * 0.71, W * 0.95 * Math.sqrt(v), W * 0.32 * Math.sqrt(v), 0, 0.85 * (1 - v), '#E9F7F8', false] : null; })]; },
    },
    {
      id: 'leaf-fall', ar: 'أوراق تسقط بهدوء', dur: 12, sky: ['#7FB7BE', '#CFE0C8', '#F0E2B4'], ground: '#8FA069', horizon: 0.82,
      at: (t, W, H) => many(12, (i) => { const u = wrap(t / 12 + h(i, 1)), s = W * mix(0.05, 0.1, h(i, 2)), sw = Math.sin(TAU * (2 * u + h(i, 3))); return ['leaf', W * (0.08 + 0.84 * h(i, 4)) + W * 0.07 * sw, H * mix(-0.06, 0.94, u), s * (0.55 + 0.45 * Math.abs(Math.cos(TAU * (2 * u + h(i, 3))))), s * 1.3, 0.7 * sw + 0.4, smooth(0, 0.05, u) * (1 - smooth(0.92, 1, u)), i % 3 ? C.olive : '#9A8B3F', false]; }),
    },
  ];

  root.LanternFX = { SPRITES, FX, byId: Object.fromEntries(FX.map((f) => [f.id, f])) };
})(globalThis);
