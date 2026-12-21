// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// §10 The motion field. These helpers check and build the `motion` object.
// They never fetch: for an `href`, the caller passes the bytes it already has.
// They do not read or write the motion format itself
// (https://avatarwhosigns.com/build/motion/). This repository has no motion
// writer, and §10.10's "the motion format's own checks" are not here.

import { fromBase64, isObj, toBase64 } from "./bytes.js";
import { sha256Hex } from "./sha256.js";
import { LIMITS, MOTION_FORMAT, type Motion } from "./types.js";

export type MotionCheck =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; rule: string; reason: string };

/**
 * Check a motion object's bytes before use (§10.6): the size limit (§10.7),
 * `bytes`, and `sha256` over the exact bytes (§10.5). For `data`, the bytes
 * that come out of decoding the base64. For `href`, the bytes as stored or as
 * received, passed in as `fileBytes`. If anything is wrong the motion MUST NOT
 * be used: the app falls back to the description, or spells.
 */
export function checkMotion(motion: Motion, fileBytes?: Uint8Array): MotionCheck {
  let bytes: Uint8Array;
  if (typeof motion.data === "string" && motion.href === undefined) {
    // §10.2: base64 with padding, no line breaks or spaces.
    const b = fromBase64(motion.data);
    if (!b) return { ok: false, rule: "§10.2", reason: "The motion's data is not base64 as the standard writes it." };
    bytes = b;
  } else if (typeof motion.href === "string" && motion.data === undefined) {
    if (!fileBytes)
      return {
        ok: false,
        rule: "§10.12",
        reason: "The motion is in another file. This code never fetches: pass the file's bytes to check it.",
      };
    bytes = fileBytes;
  } else return { ok: false, rule: "§10.1", reason: "A motion has exactly one of data or href." };
  // §10.7: no larger than 512 KiB. An app stops reading at the limit.
  if (bytes.length > LIMITS.motionBytes)
    return { ok: false, rule: "§10.7", reason: "The motion file is larger than 512 KiB." };
  // §10.5, §10.6: bytes and sha256 of the exact bytes.
  if (bytes.length !== motion.bytes)
    return { ok: false, rule: "§10.6", reason: `The motion file has ${bytes.length} bytes, not ${motion.bytes}.` };
  if (sha256Hex(bytes) !== motion.sha256)
    return { ok: false, rule: "§10.6", reason: "The motion file does not match its sha256." };
  return { ok: true, bytes };
}

/**
 * A motion object that carries `bytes` inside the profile (§10.2). The bytes
 * are kept exactly as given (§10.8): this never parses or rewrites them.
 * `face` should be false when the file has no face data (§10.11).
 */
export function motionFromBytes(bytes: Uint8Array, opts: { face?: boolean } = {}): Motion {
  if (bytes.length > LIMITS.motionBytes) throw new RangeError("A motion file is at most 512 KiB (§10.7).");
  return {
    data: toBase64(bytes),
    format: MOTION_FORMAT,
    sha256: sha256Hex(bytes),
    bytes: bytes.length,
    ...(opts.face === undefined ? {} : { face: opts.face }),
  };
}

/**
 * Does a parsed motion file hold face data (§10.11)? Face data is, in each
 * frame (`poses`), `face`, `brow`, `tongue`, `faceMatrix` and `facePts`, and in
 * `neutral`, `face` and `brow`. A file with `face: false` MUST have every one
 * of them null or absent.
 */
export function hasFaceData(motionFile: unknown): boolean {
  if (!isObj(motionFile)) return false;
  const set = (o: unknown, k: string) => isObj(o) && o[k] !== undefined && o[k] !== null;
  const poses = Array.isArray(motionFile.poses) ? motionFile.poses : [];
  return (
    poses.some((p) => ["face", "brow", "tongue", "faceMatrix", "facePts"].some((k) => set(p, k))) ||
    ["face", "brow"].some((k) => set(motionFile.neutral, k))
  );
}
