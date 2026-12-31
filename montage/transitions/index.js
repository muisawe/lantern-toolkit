// Every way to go from one shot to the next that is not a plain cut. The list is
// short on purpose: each one has a single meaning. See docs/montage-style.md.

import { lanternThrow } from './lantern-throw.js';
import { scroll } from './scroll.js';
import { daylight } from './daylight.js';
import { sand } from './sand.js';

export const TRANSITIONS = { lanternThrow, scroll, daylight, sand };
