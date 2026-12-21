// SPDX-License-Identifier: Apache-2.0
// §10 the motion field: bytes and sha256 checked before use; never fetched; kept byte for byte.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { LIMITS, checkMotion, hasFaceData, motionFromBytes, sha256Hex, toBase64 } from "@sign-names/core";

const line = new TextEncoder().encode('{"poses":[{"t":0,"face":null}],"neutral":{"face":null},"x-app":1}');

test("§10.5 sha256 here agrees with Node's, on empty, short and multi-block input", () => {
  for (const n of [0, 1, 55, 56, 64, 1000, 70_000]) {
    const b = Uint8Array.from({ length: n }, (_, i) => (i * 31) & 255);
    assert.equal(sha256Hex(b), createHash("sha256").update(b).digest("hex"));
  }
});

test("§10.2, §10.5 data round-trips: the hash is over the decoded bytes, not the base64 text", () => {
  const m = motionFromBytes(line, { face: false });
  assert.equal(m.bytes, line.length);
  assert.equal(m.sha256, sha256Hex(line));
  const c = checkMotion(m);
  assert.ok(c.ok && Buffer.from(c.bytes).equals(Buffer.from(line)));
});

test("§10.6 a wrong size or a wrong hash: the motion is not used", () => {
  const m = motionFromBytes(line);
  assert.deepEqual(checkMotion({ ...m, bytes: m.bytes + 1 }).ok, false);
  const r = checkMotion({ ...m, sha256: "0".repeat(64) });
  assert.ok(!r.ok && r.rule === "§10.6");
});

test("§10.8 one changed byte, even only spacing in the JSON, is a new file", () => {
  const m = motionFromBytes(line);
  const respaced = new TextEncoder().encode(JSON.stringify(JSON.parse(new TextDecoder().decode(line)), null, 1));
  assert.ok(!checkMotion({ ...m, data: toBase64(respaced) }).ok);
});

test("§10.2 base64 with line breaks or without padding is refused", () => {
  const m = motionFromBytes(line);
  assert.ok(!checkMotion({ ...m, data: m.data!.slice(0, 20) + "\n" + m.data!.slice(20) }).ok);
  assert.ok(m.data!.endsWith("="), "this line's length needs padding");
  assert.ok(!checkMotion({ ...m, data: m.data!.replace(/=+$/, "") }).ok);
});

test("§10.7 a motion file over 512 KiB is refused", () => {
  const big = new Uint8Array(LIMITS.motionBytes + 1);
  assert.throws(() => motionFromBytes(big), RangeError);
  const r = checkMotion({ href: "big.json", format: "https://avatarwhosigns.com/build/motion/", sha256: sha256Hex(big), bytes: big.length }, big);
  assert.ok(!r.ok && r.rule === "§10.7");
});

test("§10.12, §13.5 an href is never fetched: without the bytes in hand, it cannot be checked", () => {
  const m = { href: "https://example.org/a.json", format: "https://avatarwhosigns.com/build/motion/" as const, sha256: sha256Hex(line), bytes: line.length };
  assert.ok(!checkMotion(m).ok);
  assert.ok(checkMotion(m, line).ok);
});

test("§10.11 face data: any of the face fields in a frame or in neutral", () => {
  assert.equal(hasFaceData({ poses: [{ face: null, brow: null }], neutral: { face: null } }), false);
  assert.equal(hasFaceData({ poses: [{ facePts: [1] }] }), true);
  assert.equal(hasFaceData({ poses: [], neutral: { brow: [0] } }), true);
});
