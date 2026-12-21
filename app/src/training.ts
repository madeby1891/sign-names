// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// "Show your sign", without the camera: frames in, showings kept, a third
// showing checked. Pure, so it is tested in Node.

import { MIN_TRACK, agree, matches, trackOf, type Frame, type Match, type Track } from "../../packages/core/src/index.js";

/** A showing from recorded frames, or not enough of a hand to keep. */
export function trackFromFrames(frames: readonly Frame[]): { ok: true; track: Track } | { ok: false; track: Track } {
  const track = trackOf(frames);
  return track.length >= MIN_TRACK ? { ok: true, track } : { ok: false, track };
}

/** Two showings of one sign should agree before they are kept. */
export const agreeShowings = (a: Track, b: Track): boolean => agree(a, b);

/** Does a later showing match the kept ones? */
export const tryShowing = (kept: readonly Track[], shown: Track): Match => matches(kept, shown);
