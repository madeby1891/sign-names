// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// An on-device recognizer for one sign name, ported from the Space Is Silent
// implementation by the same author. The owner shows the sign twice. Each
// showing is kept as a short track of what a hand model saw: the hand's shape
// (its 21 points, wrist at the origin, palm length as the unit) and its place
// (the wrist from the point between the shoulders, in shoulder widths). A later
// showing is the same sign when its track lies as close to the kept ones as
// they lie to each other, however fast or slowly it was made: tracks are lined
// up in time first (dynamic time warping).
//
// §9.1: a recognizer compares on the user's own device. Nothing here sends
// anything anywhere. Pure: no camera, no storage, no network.
//
// `x-tracks` is an extension of this tool, not part of the standard. See
// docs/tracks.md.

import { isObj } from "./bytes.js";
import type { SignRecord } from "./types.js";

/** A landmark. Image points are 0..1 across and down the picture; world points are in metres. */
export type Point = { x: number; y: number; z: number };

/** One hand as a hand model gives it: 21 points in MediaPipe's order (0 is the wrist, 9 the middle knuckle). */
export type HandPoints = {
  /** 21 points in picture coordinates. */
  image: readonly Point[];
  /** 21 points in world coordinates, if the model gives them. Shape is read from these when present. */
  world?: readonly Point[];
};

/** What the camera models saw in one frame. */
export type Frame = {
  /** Milliseconds. */
  t: number;
  hands: readonly HandPoints[];
  /** The left and right shoulder in picture coordinates (MediaPipe Pose points 11 and 12), if seen. */
  shoulders?: readonly [Point, Point] | null;
  /** The picture's width over its height. */
  aspect: number;
};

/** One instant of a sign: 63 numbers of handshape, then 2 of place. */
export type Feat = number[];
/** One showing. */
export type Track = Feat[];

const SHAPE = 63;
/** How much the hand's place counts against its shape. */
const PLACE_WEIGHT = 2.2;
/** Tracks are thinned to about this many instants a second. */
const RATE = 12;
/** A showing shorter than this never matches. */
export const MIN_TRACK = 4;
const MAX_TRACK = 60;

/** The hand that is signing: the higher one in the picture when there are two. */
function signingHand(hands: readonly HandPoints[]): HandPoints | null {
  let best: HandPoints | null = null;
  for (const h of hands) {
    if (h.image.length !== 21) continue;
    if (!best || h.image[0]!.y < best.image[0]!.y) best = h;
  }
  return best;
}

/** What a frame shows of the signing hand, or null when no hand is up. */
export function featOf(frame: Pick<Frame, "hands" | "shoulders" | "aspect">): Feat | null {
  const h = signingHand(frame.hands);
  if (!h) return null;
  const p: readonly Point[] = h.world?.length === 21 ? h.world : h.image;
  const w = p[0]!;
  const palm = Math.hypot(p[9]!.x - w.x, p[9]!.y - w.y, p[9]!.z - w.z) || 1;
  const f: number[] = [];
  for (let i = 0; i < 21; i++) f.push((p[i]!.x - w.x) / palm, (p[i]!.y - w.y) / palm, (p[i]!.z - w.z) / palm);
  // Place: the wrist from the point between the shoulders, in shoulder widths. Without shoulders, from the picture's middle.
  const a = frame.aspect || 1;
  const wr = h.image[0]!;
  const [l, r] = frame.shoulders ?? [];
  if (l && r) {
    const sw = Math.hypot((l.x - r.x) * a, l.y - r.y) || 0.3;
    f.push((((wr.x - (l.x + r.x) / 2) * a) / sw) * PLACE_WEIGHT, ((wr.y - (l.y + r.y) / 2) / sw) * PLACE_WEIGHT);
  } else f.push(((wr.x - 0.5) * a * PLACE_WEIGHT) / 0.3, ((wr.y - 0.5) * PLACE_WEIGHT) / 0.3);
  return f;
}

/** A showing, from the frames recorded while it was made: the part with a hand up, thinned, to 3 decimals. */
export function trackOf(frames: readonly Frame[]): Track {
  const out: Track = [];
  let last = -Infinity;
  for (const fr of frames) {
    if (fr.t - last < 1000 / RATE) continue;
    const f = featOf(fr);
    if (!f) continue;
    out.push(f.map((x) => Math.round(x * 1000) / 1000));
    last = fr.t;
  }
  return out.length > MAX_TRACK ? out.filter((_, i) => i % Math.ceil(out.length / MAX_TRACK) === 0) : out;
}

function gap(a: Feat, b: Feat): number {
  let s = 0;
  for (let i = 0; i < SHAPE + 2; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    s += d * d;
  }
  return Math.sqrt(s);
}

/** How far apart two showings are, lined up in time: the mean gap along the best path. Infinity if either is too short. */
export function distance(a: Track, b: Track): number {
  const n = a.length;
  const m = b.length;
  if (n < MIN_TRACK || m < MIN_TRACK) return Infinity;
  let prev = new Float64Array(m + 1).fill(Infinity);
  let prevLen = new Float64Array(m + 1);
  prev[0] = 0;
  for (let i = 1; i <= n; i++) {
    const cur = new Float64Array(m + 1).fill(Infinity);
    const curLen = new Float64Array(m + 1);
    for (let j = 1; j <= m; j++) {
      const c = gap(a[i - 1]!, b[j - 1]!);
      let best = prev[j - 1]!;
      let len = prevLen[j - 1]!;
      if (prev[j]! < best) {
        best = prev[j]!;
        len = prevLen[j]!;
      }
      if (cur[j - 1]! < best) {
        best = cur[j - 1]!;
        len = curLen[j - 1]!;
      }
      cur[j] = best + c;
      curLen[j] = len + 1;
    }
    prev = cur;
    prevLen = curLen;
  }
  return prev[m]! / Math.max(1, prevLen[m]!);
}

// The bar is set from how close this person's own showings are, inside limits.
// Nobody signs the same thing the same way twice, and some people vary more
// than others. One fixed bar for everyone would lock some signers out and let
// anything through for others. Measured on the author's own signing: one
// window against itself thinned differently sits 0.46 apart (95% under 1.21);
// two different windows sit 3.4 apart or more (the nearest 5% of 990 pairs).
/** The bar is never tighter than this. */
const FLOOR = 1.4;
/** A later showing may sit this many times farther off than the kept ones sit from each other. */
const SLACK = 1.5;
/** And never looser than this, still well inside the gap between different signing. */
const CEILING = 2.4;

function barFor(kept: readonly Track[]): number {
  let widest = 0;
  for (let i = 0; i < kept.length; i++)
    for (let j = i + 1; j < kept.length; j++) widest = Math.max(widest, distance(kept[i]!, kept[j]!));
  if (!Number.isFinite(widest)) return FLOOR;
  return Math.min(CEILING, Math.max(FLOOR, widest * SLACK));
}

export type Match = { ok: boolean; distance: number; bar: number };

/** Is this showing the kept sign? */
export function matches(kept: readonly Track[], shown: Track): Match {
  const bar = barFor(kept);
  let best = Infinity;
  for (const k of kept) best = Math.min(best, distance(k, shown));
  return { ok: best <= bar, distance: best, bar };
}

/** Two showings of one sign should agree. If they do not, the owner is asked to show it again. */
export const agree = (a: Track, b: Track): boolean => distance(a, b) <= CEILING;

// ---------------------------------------------------------------- x-tracks

/** The record field this tool uses. An `x-` extension (§12.5), not part of the standard. */
export const X_TRACKS = "x-tracks";
/** Most showings kept on one record. */
export const MAX_TAKES = 5;

/** `x-tracks`: `{ "v": 1, "takes": [track, ...] }`. */
export type XTracks = { v: 1; takes: Track[] };

const isTrack = (t: unknown): t is Track =>
  Array.isArray(t) &&
  t.length >= MIN_TRACK &&
  t.length <= MAX_TRACK &&
  t.every((f) => Array.isArray(f) && f.length === SHAPE + 2 && f.every((x) => typeof x === "number" && Number.isFinite(x)));

/** The kept showings on a record, or null when it has none or they are not version 1 as this tool writes them. */
export function readTracks(record: Pick<SignRecord, `x-${string}`>): Track[] | null {
  const x = (record as Record<string, unknown>)[X_TRACKS];
  if (!isObj(x) || x.v !== 1 || !Array.isArray(x.takes)) return null;
  if (x.takes.length < 1 || x.takes.length > MAX_TAKES || !x.takes.every(isTrack)) return null;
  return x.takes as Track[];
}

/** The `x-tracks` value for these showings. */
export function tracksValue(takes: readonly Track[]): XTracks {
  if (takes.length < 1 || takes.length > MAX_TAKES || !takes.every(isTrack))
    throw new RangeError(`x-tracks holds 1 to ${MAX_TAKES} showings, each ${MIN_TRACK} to ${MAX_TRACK} instants of ${SHAPE + 2} numbers.`);
  return { v: 1, takes: takes.map((t) => t.map((f) => [...f])) };
}
