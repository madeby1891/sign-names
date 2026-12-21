// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/

import type { Profile, Share } from "./types.js";

/**
 * A copy of the profile with only the records at the chosen share levels.
 *
 * §11.2: a writer MUST be able to save a copy with only the records at the
 * share levels the owner chooses. §4.2: records outside the yes are left out
 * of the copy, not sent and ignored. §12.5: `x-` fields stay, on the profile
 * and on every record kept. §5.4: `terms` stays.
 *
 * A retired record is always `private` (§6.9), so it leaves only in a copy
 * that includes `private`. If the profile was signed, the copy's bytes differ:
 * it needs a signature of its own (§11.8).
 */
export function exportFor(profile: Profile, shares: Iterable<Share>): Profile {
  const keep = new Set(shares);
  // A deep copy: the caller's profile is never changed. A profile is JSON (§1.1), so JSON copies it whole.
  const copy = JSON.parse(JSON.stringify(profile)) as Profile;
  copy.names = copy.names.filter((r) => keep.has(r.share));
  return copy;
}

/** The share levels a profile's records are at, in the standard's order. */
export function sharesIn(profile: Profile): Share[] {
  const at = new Set(profile.names.map((r) => r.share));
  return (["private", "family", "community", "public"] as const).filter((s) => at.has(s));
}

/** The profile as the text of `sign-names.json`: two-space JSON, a final new line, no byte order mark (§1.1). */
export const profileText = (profile: Profile): string => `${JSON.stringify(profile, null, 2)}\n`;
