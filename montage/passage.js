// The passage through the lantern, ready to use in a cut sheet:
//
//   .join('lanternThrow', { for: 2.6, hand: 'light: ...', ...passage(night, valley) })
//   .join('lanternThrow', { for: 2.4, back: true, hand: 'light: ...', ...passage(night, sky) })
//
// night: the home with the lantern (places/home.js). story: any scene with a `disc`
// (places/sun.js), or without one when the story opens under a roof.

const smooth = (x) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

export const passage = (night, story) => ({
  settings: () => ({ lamp: night.light.at, ...(story.disc ? { sun: story.disc.position } : {}), people: night.people, keep: [night.light.body] }),
  // p: 0 at home, 1 in the story. The flame goes out here as it lights up there.
  dress(p) {
    night.light.set(1 - smooth((p - 0.49) / 0.13));
    if (story.disc) story.disc.material.opacity = smooth((p - 0.93) / 0.07);
  },
});
