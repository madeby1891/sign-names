// SPDX-License-Identifier: Apache-2.0
// tracks: the on-device recognizer (§9.1), and the x-tracks extension of this tool (docs/tracks.md).

import assert from "node:assert/strict";
import { test } from "node:test";
import { agree, distance, featOf, matches, readTracks, trackOf, tracksValue, type Frame, type Point } from "@sign-names/core";

/** A hand with its fingers curled by `curl` (0 open, 1 fist), wrist at (x, y) in the picture. */
function hand(x: number, y: number, curl: number, jitter: number, seed: number) {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * jitter;
  const world: Point[] = [{ x: 0, y: 0, z: 0 }];
  for (let f = 0; f < 5; f++)
    for (let k = 1; k <= 4; k++) {
      const reach = 0.02 * k * (1 - 0.6 * curl);
      world.push({ x: (f - 2) * 0.018 + r(), y: -reach + r(), z: -0.02 * curl * k + r() });
    }
  return { image: world.map((p) => ({ x: x + p.x, y: y + p.y, z: p.z })), world };
}
const shoulders: [Point, Point] = [{ x: 0.62, y: 0.55, z: 0 }, { x: 0.38, y: 0.55, z: 0 }];

/** A showing: the hand moves along `path` while its shape goes from c0 to c1, over `ms`. */
function showing(path: (u: number) => [number, number], c0: number, c1: number, ms: number, seed: number): Frame[] {
  const out: Frame[] = [];
  for (let t = 0; t <= ms; t += 33) {
    const [x, y] = path(t / ms);
    out.push({ t, aspect: 16 / 9, hands: [hand(x, y, c0 + (c1 - c0) * (t / ms), 0.002, seed + t)], shoulders });
  }
  return out;
}
const tapChin = (u: number): [number, number] => [0.52, 0.32 + 0.03 * Math.sin(u * Math.PI * 4)];
const sweepChest = (u: number): [number, number] => [0.4 + 0.2 * u, 0.62];
const kept = () => [trackOf(showing(tapChin, 0.2, 0.2, 1400, 1)), trackOf(showing(tapChin, 0.2, 0.2, 1500, 99))];

test("a frame with no hand has nothing in it; a hand gives 63 numbers of shape and 2 of place", () => {
  assert.equal(featOf({ hands: [], aspect: 1 }), null);
  assert.equal(featOf({ hands: [hand(0.5, 0.5, 0, 0, 1)], shoulders, aspect: 1 })!.length, 65);
  assert.equal(featOf({ hands: [hand(0.5, 0.5, 0, 0, 1)], aspect: 1 })!.length, 65, "no shoulders: place from the picture's middle");
});

test("the same sign shown again matches, fast or slow", () => {
  const k = kept();
  assert.ok(agree(k[0]!, k[1]!));
  assert.ok(matches(k, trackOf(showing(tapChin, 0.2, 0.2, 900, 7))).ok, "faster");
  assert.ok(matches(k, trackOf(showing(tapChin, 0.2, 0.2, 2400, 13))).ok, "slower");
});

test("a different place, or a different handshape, does not match", () => {
  const k = kept();
  assert.ok(!matches(k, trackOf(showing(sweepChest, 0.2, 0.2, 1400, 5))).ok, "same shape, at the chest");
  assert.ok(!matches(k, trackOf(showing(tapChin, 1, 1, 1400, 5))).ok, "a fist at the chin");
  assert.ok(!agree(k[0]!, trackOf(showing(sweepChest, 0.9, 0.9, 1400, 3))));
});

test("too short a showing never matches", () => {
  const k = kept();
  assert.equal(distance(k[0]!, trackOf(showing(tapChin, 0.2, 0.2, 120, 2))), Infinity);
  assert.ok(!matches(k, []).ok);
});

test("x-tracks: { v: 1, takes } round-trips on a record, and anything else is not read", () => {
  const takes = kept();
  const record = { "x-tracks": tracksValue(takes) };
  assert.deepEqual(readTracks(JSON.parse(JSON.stringify(record))), takes);
  assert.equal(readTracks({}), null);
  assert.equal(readTracks({ "x-tracks": { v: 2, takes } }), null, "a later version this code does not know");
  assert.equal(readTracks({ "x-tracks": { v: 1, takes: [[[1, 2]]] } }), null, "a track of the wrong shape");
  assert.throws(() => tracksValue([]), RangeError);
});
