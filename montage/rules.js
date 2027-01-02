// The limits of our style, as numbers. The checker reads this file, the mixer
// takes its levels from it and the lab draws with it.
//
// Two kinds of number live here, and docs/montage-research.md says which is which:
//   measured   from a standard or a study (flashes, reading speed, sound levels)
//   ours       a choice we made for a calm series, to be tuned after watching with children

export const FPS = 24;

export const LIMITS = {
  film: { max: 90 }, // seconds, the end card included; from the series bible
  shot: {
    min: 3, // seconds; ours
    max: 10, // ours, longer needs a reason (why: '...')
    meanMin: 4.5, // the average over the whole film
    meanMax: 8.5,
  },
  camera: {
    speed: 0.08, // frame widths a second; ours
  },
  eye: {
    jump: 170, // pixels the eye may have to travel over a cut; ours, after Murch and Smith
  },
  words: {
    first: 2, // the first word is spoken by then; from the series bible
    firstGood: 0.5, // better by then; ours, see docs/shorts-retention-reference.md, section 2
    cps: 14, // letters a second; above it a note. Slow narration sits near 13
    cpsMax: 17, // above it a failure; the limit Netflix sets for children
    cardMin: 0.83, // seconds a card stays
    wordMin: 0.5, // when it is a single word
    cardMax: 7,
    faceGap: 8, // pixels between a caption and a head
  },
  breath: {
    is: 1.4, // a silence of the voice this long counts as a breath
    min: 1, // how many a film needs at least, apart from the two passages
    max: 4,
    longest: 3.6, // no longer silence than this, passages included
  },
  cut: {
    afterWord: 0.2, // seconds between the end of a word and a cut
  },
  sound: {
    lufs: -14, // whole programme
    truePeak: -1.5,
    voice: -20, // working level of every spoken line before the last step
    effect: -30,
    bed: -38,
    effectUnderVoice: -4,
    bedUnderVoice: -6,
    together: 2, // effects heard at the same moment
    beds: 2, // backgrounds of one place
    side: 0.5, // how far to one side a thing at the edge of the picture is heard (1: in one ear only); ours
    echoOfVoice: -5, // a voice wakes the room this much less than a thing does, so that every word stays clear; ours
    clean: { // of spoken lines, montage/sound/clean.mjs; ours
      fadeIn: 0.004, // seconds
      fadeOut: 0.008,
      rumble: 70, // everything below goes; the lowest voices begin near 85
      sFrom: 5000, // the upper part that an s lives in
      sAbove: -11, // dB against the speech: more than that is sharp
      sMost: 5, // it steps back by no more
      hissBelow: -28, // dB against the speech: what is louder is no noise but a line without a pause
      hissAbove: -62, // what is quieter nobody hears
      hissMost: 8,
    },
  },
  light: {
    // Two opposite changes of light, over a quarter of the picture, closer than this,
    // make a pair. The standard allows three pairs a second. We allow none.
    step: 0.1, // change of relative luminance; measured (WCAG 2.3.1)
    dark: 0.8, // only when the darker side is below this; measured
    area: 0.25, // of the whole picture; ours. The standard measures a smaller window, see below
    window: 0.74, // side of that window in picture widths: 10 degrees of sight, a phone held at 30 cm
    repeats: 4, // a point whose light turns back this often within a second flickers; the standard forbids 6
    apart: 1, // seconds; ours
    ramp: 0.16, // change of the average light in a quarter of a second, cuts apart; ours
    white: 0.3, // share of the picture that may be nearly white; ours
  },
};

// Every join means one thing. `where`: the worlds it may join. `most`: in one film.
export const JOINS = {
  cut: { means: 'the same page goes on', where: 'same', length: [0, 0], most: Infinity },
  lanternThrow: { means: 'from one world to the other', where: 'other', length: [2, 3.6], most: 2 },
  scroll: { means: 'and then', where: 'story', length: [2.4, 3.4], most: 2 },
  daylight: { means: 'later, in the same place', where: 'story', length: [1.8, 3.2], most: 1 },
  sand: { means: 'far away from here', where: 'story', length: [1.6, 3], most: 1 },
};

// What one shot can hand to the next. Every join names one: hand: 'shape: ...'
export const HANDS = ['light', 'look', 'shape', 'sound', 'word', 'move'];

// How a place answers a sound (montage/sound/room.mjs). level: all its answers together, dB against the
// sound itself. long: seconds until they have died away. near: when the nearest walls answer. soft: what
// is higher its walls swallow. Under an open sky nothing answers. Ours, to be judged by ear.
export const PLACES = {
  courtyard: { level: -14, long: 0.5, near: [0.011, 0.038], soft: 4200 }, // four walls of clay and no roof
  well: { level: -7, long: 1.25, near: [0.004, 0.022], soft: 4600 }, // a shaft of stone with water in it
  burrow: { level: -9, long: 0.2, near: [0.002, 0.009], soft: 2600 }, // earth all round, very near
};

// The breath of light between two worlds belongs to neither, so no place answers it.
export const BETWEEN = ['cross', 'gather'];

// Words that are said without any echo, and with nothing added to what sounds beside them: the teller says them in
// his own plain voice. Names of prophets and angels are in NAMED below.
export const PLAIN = /\b(allah|qur['’]?an|lord)\b|ﷺ/i;

// Sounds a person makes by being there. Never in a story shot that carries `sacred: '...'`:
// by ear alone they would say that a prophet, an angel or a jinni is moving about.
export const PRESENCE = ['sand1', 'sand2', 'sand3', 'cloth', 'page', 'setdown', 'far'];

// A line that names one of these needs `sacred: '...'` on its shot: one sentence that
// says what the picture shows instead. The reviewer reads those sentences first.
// Khidr, Luqman, Dhul-Qarnayn and Maryam are here too, until the reviewer decides otherwise.
export const NAMED = /\b(prophets?|messengers?|angels?|jibr[iy]l|jibreel|jinn|iblis|shaytan|satan|sulayman|nuh|ibrahim|isma['’]?il|is['’]?haq|ya['’]?qub|yusuf|musa|harun|dawud|ayyub|yunus|zakariyya|yahya|isa|adam|lut|hud|salih|shu['’]?ayb|idris|ilyas|al-?yasa|dhul[- ]?(kifl|qarnayn)|khidr|luqman|maryam|muhammad)\b|ﷺ/i;
