// The mouth shapes of an English word, from its spelling. No download and no dictionary: about
// forty rules, and a list of the words of our own scripts that do not follow them.
//
//   parts('small').map((p) => p.mouth)   S MBP O L
//
// The shapes are those of engine3d/face.js: MBP lips closed, FV teeth on the lip, S teeth together
// (s z ch sh j), L tongue up (l, th), AI wide open, E wide, O round, U small and round. And N, hardly
// open (t d n k g): montage/acting.js draws it as a narrow E.
// The weight says how much a shape is missed when it is left out, for there is not time for all
// of them: lips that must close 4, a stressed vowel 3, another vowel 2, teeth and tongue 1.

// A line of the list: how the word sounds, in the short writing of SOUND below.
const ODD = {
  a: 'e', i: 'I', "i'll": 'Il', "i'm": 'Im', the: 'De', to: 'tu', do: 'du', does: 'dAz', "don't": 'dOnt', done: 'dAn', doing: 'du-ing', did: 'did', "didn't": 'didnt', of: 'Av', off: 'of', one: 'wAn', once: 'wAns', only: 'Onli', two: 'tu', who: 'hu', was: 'wAz', were: 'wUr', what: 'wAt', want: 'wont', wanted: 'wonted', water: 'woter',
  are: 'ar', have: 'hav', gave: 'g8v', forgave: 'forg8v', give: 'giv', gives: 'givz', says: 'sez', said: 'sed', been: 'bin', be: 'bi', he: 'hi', she: 'Si', me: 'mi', we: 'wi', her: 'hUr', here: 'hir', there: 'Der', "there's": 'Derz', their: 'Der', they: 'D8', them: 'Dem', then: 'Den', this: 'Dis', that: 'Dat', "that's": 'Dats', those: 'DOz', with: 'wiT', without: 'wiTWt',
  you: 'yu', your: 'yor', yours: 'yorz', young: 'yAng', years: 'yirz', our: 'War', ours: 'Warz', out: 'Wt', house: 'hWs', hours: 'Warz', owners: 'Onerz', other: 'ADer', others: 'ADerz', another: 'enADer', mother: 'mADer', together: 'tugeDer', nothing: 'nATing', something: 'sAmTing', some: 'sAm', someone: 'sAmwAn', come: 'kAm', coming: 'kAming', became: 'bik8m',
  love: 'lAv', loved: 'lAvd', loves: 'lAvz', above: 'ebAv', move: 'muv', moved: 'muvd', moving: 'muving', lose: 'luz', lost: 'lost', most: 'mOst', both: 'bOT', gold: 'gOld', old: 'Old', told: 'tOld', sold: 'sOld', hold: 'hOld', cold: 'kOld', go: 'gO', goes: 'gOz', going: 'gO-ing', no: 'nO', so: 'sO', sooo: 'sOO', also: 'olsO', open: 'Open', over: 'Over', moment: 'mOment', nobody: 'nObodi',
  door: 'dor', doors: 'dorz', floor: 'flor', poor: 'por', poured: 'pord', four: 'for', fought: 'fot', thought: 'Tot', bought: 'bot', brought: 'brot', taught: 'tot', daughter: 'doter', laugh: 'laf', laughed: 'laft', enough: 'inAf', through: 'Tru', though: 'DO', tough: 'tAf', caught: 'kot', know: 'nO', knows: 'nOz', known: 'nOn', knew: 'nu', new: 'nu', news: 'nuz', own: 'On', bow: 'bW', bowl: 'bOl', bowls: 'bOlz', grow: 'grO', grows: 'grOz', low: 'lO', slow: 'slO', snow: 'snO', show: 'SO', showed: 'SOd', shows: 'SOz', throw: 'TrO', window: 'windO', follow: 'folO', tomorrow: 'tumorO', rows: 'rOz', row: 'rO', swallow: 'swolO', swallowed: 'swolOd',
  great: 'gr8t', break: 'br8k', bread: 'bred', head: 'hed', heard: 'hUrd', heart: 'hart', hearts: 'harts', heavy: 'hevi', leather: 'leDer', ready: 'redi', instead: 'insted', death: 'deT', dead: 'ded', bear: 'ber', wear: 'wer', earth: 'UrT', early: 'Urli', learn: 'lUrn', pleasure: 'pleZer', treasure: 'treZer', create: 'kri8t', creature: 'kriCer', creatures: 'kriCerz', idea: 'IdiA', friend: 'frend', friends: 'frendz', people: 'pipel', believe: 'biliv', believed: 'bilivd', believer: 'biliver', believers: 'biliverz', piece: 'pis', field: 'fild', quiet: 'kwIet',
  any: 'eni', anyone: 'eniwAn', anyway: 'eniw8', many: 'meni', every: 'evri', everyone: 'evriwAn', everybody: 'evribodi', everything: 'evriTing', ever: 'ever', never: 'never', forever: 'forever', even: 'iven', evening: 'ivning', live: 'liv', lived: 'livd', living: 'living', river: 'river', little: 'litel', middle: 'midel', city: 'siti', pity: 'piti', busy: 'bizi', build: 'bild', building: 'bilding', built: 'bilt', fruit: 'frut', juice: 'Jus', guide: 'gId', guidance: 'gIdens', trouble: 'trAbel', double: 'dAbel', country: 'kAntri', could: 'kud', would: 'wud', should: 'Sud', shall: 'Sal', put: 'put', push: 'puS', pull: 'pul', pulled: 'puld', full: 'ful', use: 'yuz', used: 'yuzd', huge: 'hyuJ', truth: 'truT', true: 'tru', blue: 'blu', ruling: 'ruling', judge: 'JAJ', jumped: 'JAmpt', sure: 'Sur', sugar: 'Suger', ocean: 'OSen',
  very: 'veri', bury: 'beri', carry: 'keri', carried: 'kerid', marry: 'meri', sorry: 'sori', worry: 'wUri', worried: 'wUrid', story: 'stori', marching: 'marCing', word: 'wUrd', words: 'wUrdz', work: 'wUrk', world: 'wUrld', worship: 'wUrSip', worst: 'wUrst', war: 'wor', warm: 'worm', walk: 'wok', walked: 'wokt', walking: 'woking', talk: 'tok', talking: 'toking', all: 'ol', always: 'olw8z', small: 'smol', tall: 'tol', call: 'kol', called: 'kold', calls: 'kolz', wall: 'wol', fall: 'fol', valley: 'vali', animal: 'animel', animals: 'animelz', salt: 'solt', half: 'haf', calm: 'kam', palm: 'pam', straw: 'stro', saw: 'so', dawn: 'don', paws: 'poz', cause: 'koz', because: 'bikoz',
  eye: 'I', eyes: 'Iz', eight: '8t', neighbor: 'n8ber', neighbors: 'n8berz', weigh: 'w8', prayer: 'prer', prayers: 'prerz', pray: 'pr8', prays: 'pr8z', ground: 'grWnd', mountain: 'mWnten', mountains: 'mWntenz', noticed: 'nOtist', notice: 'nOtis', promise: 'promis', promised: 'promist', purpose: 'pUrpes', giant: 'JIent', giraffes: 'Jirafs', imagine: 'imaJin', magic: 'maJik', danger: 'd8nJer', dangers: 'd8nJerz', strange: 'str8nJ', entrance: 'entrens', honest: 'onest', hour: 'War', island: 'Ilend', listen: 'lisen', listened: 'lisend', climb: 'klIm', climbed: 'klImd', climbs: 'klImz', wrong: 'rong', wrongdoers: 'rongduerz', knock: 'nok', iron: 'Iern', patience: 'p8Sens', patient: 'p8Sent', special: 'speSel', serious: 'siri-es', companions: 'kempanyenz', reason: 'rizen', person: 'pUrsen', soldiers: 'sOlJerz', shoe: 'Su', shoes: 'Suz', whole: 'hOl', whose: 'huz', whale: 'w8l', about: 'ebWt', across: 'ekros', again: 'egen', against: 'egenst', ago: 'egO', alone: 'elOn', along: 'elong', among: 'emAng', away: 'ew8', apart: 'epart', asleep: 'eslip', awake: 'ew8k', mercy: 'mUrsi', messenger: 'mesenJer', bird: 'bUrd', birds: 'bUrdz', first: 'fUrst', third: 'TUrd', thirsty: 'TUrsti', turn: 'tUrn', turned: 'tUrnd', hurt: 'hUrt', returned: 'ritUrnd', burst: 'bUrst', dirt: 'dUrt', girl: 'gUrl', stirred: 'stUrd', sun: 'sAn', son: 'sAn', but: 'bAt', just: 'JAst', must: 'mAst', much: 'mAC', such: 'sAC', up: 'Ap', us: 'As', under: 'Ander', until: 'Antil', unless: 'Anles', upon: 'Apon', mud: 'mAd', drunk: 'drAnk', front: 'frAnt', month: 'mAnT', money: 'mAni', honey: 'hAni', tongue: 'tAng', apostle: 'eposel', touch: 'tAC', touched: 'tACt', touching: 'tACing', buy: 'bI', reward: 'riword', rewarded: 'riworded', lion: 'lIen', lions: 'lIenz', lying: 'lIing', dying: 'dIing', tiny: 'tIni', today: 'tud8', tonight: 'tunIt', knowing: 'nOing', gone: 'gon', "she's": 'Siz', "he's": 'hiz', maybe: 'm8bi', sharing: 'Sering', began: 'bigan', begin: 'bigin', before: 'bifor', behind: 'bihInd', below: 'bilO', beside: 'bisId', children: 'Cildren', child: 'CIld', family: 'famili', few: 'fyu', please: 'pliz', these: 'Diz',
  // Names and Arabic words, as our voices say them.
  allah: 'ol-lah', "allah's": 'ol-lahz', alfil: 'alfil', alkahf: 'alkahf', makkah: 'mak-ka', "ka'bah": 'kaba', kabah: 'kaba', muhammad: 'mu-ham-mad', sulayman: 'sul8man', yunus: 'yunus', yusuf: 'yusuf', nuh: 'nuh', musa: 'musa', saba: 'saba', sulaymans: 'sul8manz', surah: 'sura', sha: 'Sa', "qur'an": 'kur-an', quran: 'kur-an', jinn: 'Jin', judi: 'Judi', "du'a": 'du-a', dua: 'du-a', ilaha: 'ilaha', illa: 'il-la', inni: 'in-ni', kuntu: 'kuntu', la: 'la', subhanaka: 'subhanaka', minazzalimin: 'minazzalimin', salam: 'salam', assalamu: 'as-salamu', alaykum: 'al8kum', bismillah: 'bismil-lah', alhamdulillah: 'alhamdulil-lah', insha: 'inSa', anta: 'anta', in: 'in',
};

// What each sign of the short writing does with the mouth.
const SOUND = {
  p: 'MBP', b: 'MBP', m: 'MBP', f: 'FV', v: 'FV', w: 'U', r: 'U', y: 'E',
  s: 'S', z: 'S', t: 'N', d: 'N', n: 'N', k: 'N', g: 'N', x: 'S', q: 'N', S: 'S', C: 'S', J: 'S', Z: 'S', l: 'L', T: 'L', D: 'L',
  a: 'AI', A: 'AI', I: ['AI', 'E'], 8: 'E', e: 'E', i: 'E', o: 'O', O: ['O', 'U'], u: 'U', U: 'U', W: ['AI', 'U'],
};
const VOWEL = /[aAI8eioOuUW]/;

// Spelling to short writing: the first rule that fits at a place is taken. # the start, $ the end.
const RULES = [
  [/^tion/, 'Sen'], [/^sion/, 'Zen'], [/^ture/, 'Cer'], [/^ough/, 'o'], [/^augh/, 'o'], [/^eigh/, '8'], [/^igh/, 'I'],
  [/^tch/, 'C'], [/^dge/, 'J'], [/^sch/, 'sk'], [/^ch/, 'C'], [/^sh/, 'S'], [/^th/, 'T'], [/^ph/, 'f'], [/^wh/, 'w'], [/^ck/, 'k'], [/^qu/, 'kw'], [/^ng/, 'ng'], [/^gh/, 'g'],
  [/^(ai|ay|ei|ey)/, '8'], [/^(ee|ea|ie)/, 'i'], [/^oo/, 'u'], [/^oar/, 'or'], [/^oa/, 'O'], [/^(ou|ow)/, 'W'], [/^(oi|oy)/, 'oI'], [/^(au|aw)/, 'o'], [/^(ew|ue|ui)/, 'u'],
  [/^are$/, 'er'], [/^(er|ir|ur)/, 'Ur'], [/^or/, 'or'], [/^ar/, 'ar'],
  [/^a(?=[bcdfgklmnprstvz]e(s|d|r)?$)/, '8'], [/^i(?=[bcdfgklmnprstvz]e(s|d|r)?$)/, 'I'], [/^o(?=[bcdfgklmnprstvz]e(s|d|r)?$)/, 'O'], [/^u(?=[bcdfgklmnprstvz]e(s|d|r)?$)/, 'u'],
  [/^a(?=[bcdfgklmnpstvz]ing$)/, '8'], [/^i(?=[bcdfgklmnpstvz]ing$)/, 'I'], [/^o(?=[bcdfgklmnpstvz]ing$)/, 'O'], [/^i(?=nd|ld)/, 'I'],
  [/^c(?=[eiy])/, 's'], [/^c/, 'k'], [/^j/, 'J'], [/^x/, 'ks'], [/^a/, 'a'], [/^e/, 'e'], [/^i/, 'i'], [/^o/, 'o'], [/^u/, 'A'],
];

export function sounds(word) {
  const w = word.toLowerCase().replace(/’/g, "'").replace(/[^a-z']/g, '');
  if (ODD[w]) return ODD[w];
  let rest = w.replace(/'/g, '');
  let end = '';
  // Endings that change nothing before them.
  const less = rest.match(/^(.{3,})(ly|ful|ness|less)$/);
  if (less) return sounds(less[1]) + { ly: 'li', ful: 'ful', ness: 'nes', less: 'les' }[less[2]];
  if (rest.length > 3 && /[^aeiou]y$/.test(rest)) { rest = rest.slice(0, -1); end = 'i'; }
  else if (/[^aeiou]y$/.test(rest)) { rest = rest.slice(0, -1); end = 'I'; }
  else if (/[^aeiouylr]ed$/.test(rest) && !/[td]ed$/.test(rest) && rest.length > 3) { rest = rest.slice(0, -2) + (/[^aeiou][aiou][bcdfgklmnprstvz]ed$/.test(rest) ? 'e' : ''); end = 't'; }
  else if (/[^aeiouszxcgh]es$/.test(rest) && rest.length > 4) { rest = rest.slice(0, -1); end = 'z'; } // waves: the e is silent
  if (/[^aeiou]le$/.test(rest) && rest.length > 3) { rest = rest.slice(0, -2); end = `el${end}`; }
  let out = '';
  for (let i = 0; i < rest.length;) {
    const here = rest.slice(i);
    if (here === 'e' && i > 1) break; // silent at the end
    const [rule, to] = RULES.find(([r]) => r.test(here)) ?? [/^./, here[0]];
    out += to;
    i += here.match(rule)[0].length;
    if (/[^aeiou]/.test(here[0]) && rest[i] === here[0] && here.match(rule)[0].length === 1) i++; // a doubled letter is one sound
  }
  return out + end;
}

// Every sound of a word with the mouth it asks for:
// [{ sign, mouth, weight, vowel, schwa: a vowel nobody stresses, half: one of a gliding pair, lip: must be seen to close }]
export function parts(word) {
  const out = [];
  let first = true; // the first full vowel carries the stress, near enough
  for (const c of sounds(word)) {
    if (c === 'h') { out.push({ sign: c, mouth: null, weight: 0 }); continue; } // no mouth of its own: it takes that of the next vowel
    if (!SOUND[c]) continue;
    const vowel = VOWEL.test(c);
    const pair = [SOUND[c]].flat();
    pair.forEach((mouth, i) => {
      const lip = mouth === 'MBP' || mouth === 'FV';
      out.push({ sign: i ? (mouth === 'E' ? 'i' : 'u') : c, mouth, weight: lip ? 4 : vowel ? (i ? 1.5 : first && c !== 'e' ? 3 : 2) : c === 'w' ? 2 : 1, vowel, schwa: c === 'e' && !first, half: pair.length > 1, lip });
    });
    if (vowel && c !== 'e') first = false;
  }
  out.forEach((p, i) => { p.mouth ??= out.slice(i).find((q) => q.mouth)?.mouth ?? 'E'; });
  return out.length ? out : [{ sign: 'e', mouth: 'E', weight: 2, vowel: true }];
}

// Sounds in time to mouths in time. There is not room for every sound: a mouth stands at least
// HOLD seconds, or it is a flicker. Lips that must close and stressed vowels take the time they
// need from the light sounds beside them; the light ones give way.
//   list  [[from, mouth or null, weight, loud], ...] as in lips.json, till: when the line ends
export const HOLD = 2 / 24;
export function steps(list, till, hold = HOLD) {
  const s = list.map(([from, mouth, weight, loud], i) => ({ from, to: list[i + 1]?.[0] ?? till, mouth, weight, loud })).filter((p) => p.to > p.from);
  const near = 1e-6;
  // A silence too short to be seen belongs to the sound before it.
  const join = () => {
    for (let i = s.length - 1; i > 0; i--) {
      const [a, b] = [s[i - 1], s[i]];
      if (a.mouth !== b.mouth && !(b.mouth === null && b.to - b.from < PAUSE)) continue;
      if (a.mouth === b.mouth) { a.weight = Math.max(a.weight, b.weight); a.loud = Math.max(a.loud, b.loud); }
      a.to = b.to;
      s.splice(i, 1);
    }
  };
  join();
  const long = (p) => p.to - p.from;
  for (;;) {
    const short = s.filter((p) => p.mouth !== null && long(p) < hold - near).sort((a, b) => b.weight - a.weight || long(b) - long(a))[0];
    if (!short || s.length === 1) break;
    const i = s.indexOf(short);
    const [a, b] = [s[i - 1], s[i + 1]];
    // First what a neighbour can spare.
    const spare = (p) => (p && p.mouth !== null ? Math.max(0, long(p) - hold) : 0);
    let need = hold - long(short);
    if (spare(a) + spare(b) >= need - near) {
      const fromB = Math.min(spare(b), Math.max(need / 2, need - spare(a)));
      short.to += fromB; if (b) b.from = short.to;
      need -= fromB;
      short.from -= need; if (a) a.to = short.from;
      continue;
    }
    // No room for all: of it and its neighbours the one that is missed least goes, the shorter of two alike.
    const goes = [a, short, b].filter((p) => p && p.mouth !== null).sort((p, q) => p.weight - q.weight || long(p) - long(q))[0];
    const g = s.indexOf(goes);
    const [l, r] = [s[g - 1], s[g + 1]];
    const heir = !l || l.mouth === null ? r : !r || r.mouth === null ? l : l === short ? l : r === short ? r : l.weight >= r.weight ? l : r;
    if (!heir) break;
    if (heir === r) r.from = goes.from; else l.to = goes.to;
    s.splice(g, 1);
    join();
  }
  return s;
}
const PAUSE = 0.13;

// Without a hearing of the recording: the sounds of each word spread over its time, stressed ones longer.
export function spread(words) {
  const out = [];
  words.forEach(({ word, from, to }, i) => {
    const list = parts(word);
    const size = list.map((p) => (p.vowel ? (p.weight >= 3 ? 1.8 : p.schwa || p.half ? 0.8 : 1.2) : 0.9));
    const all = size.reduce((a, b) => a + b, 0);
    const speech = Math.min(to - from, 0.1 + all * 0.13);
    let t = from;
    list.forEach((p, k) => { out.push([t, p.mouth, p.weight, 0.9]); t += (speech * size[k]) / all; });
    if ((words[i + 1]?.from ?? Infinity) - t > 0.005) out.push([t, null, 0, 0]);
  });
  return out;
}
