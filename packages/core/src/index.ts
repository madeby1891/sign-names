// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// @sign-names/core: reference code for the Sign Names standard, draft 0.4.
// Zero dependencies. Works in browsers and Node >= 20.

export * from "./types.js";
export { validate, readProfile, validateRegisterFile, duplicateKey, versionFor, schemaFor, today } from "./validate.js";
export type { Note, Validation, ValidateOptions, Read } from "./validate.js";
export { choose, nameKey, SETTINGS } from "./choose.js";
export type { ChooseRequest, Choice, Candidate, Held, Sources, SourceInfo, SourceKind, Step, Trust, ViewerGroup } from "./choose.js";
export { exportFor, sharesIn, profileText } from "./export.js";
export { checkMotion, motionFromBytes, hasFaceData } from "./motion.js";
export type { MotionCheck } from "./motion.js";
export {
  generateKeys,
  publicKeyText,
  exportPrivateKey,
  importPrivateKey,
  publicKeyFromJwk,
  signBytes,
  verifyBytes,
  signatureState,
  decideCopy,
} from "./signature.js";
export type { Keys, SignatureState, CopyDecision } from "./signature.js";
export { featOf, trackOf, distance, matches, agree, readTracks, tracksValue, X_TRACKS, MAX_TAKES, MIN_TRACK } from "./tracks.js";
export type { Point, HandPoints, Frame, Feat, Track, Match, XTracks } from "./tracks.js";
export { sha256Hex } from "./sha256.js";
export { check as checkSchema } from "./schemaCheck.js";
export type { Schema, Problem } from "./schemaCheck.js";
export { toBase64, fromBase64, toBase64Url, fromBase64Url, utf8Encode, utf8Decode } from "./bytes.js";
