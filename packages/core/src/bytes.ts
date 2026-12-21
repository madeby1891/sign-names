// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// Byte helpers that behave the same in browsers and Node >= 20. No Buffer.

const enc = new TextEncoder();

export const utf8Encode = (s: string): Uint8Array => enc.encode(s);

/** UTF-8 to text, or null when the bytes are not UTF-8. A leading byte order mark is skipped (§1.1). */
export function utf8Decode(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** base64 with padding (RFC 4648 §4). */
export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Strict base64 (RFC 4648 §4: padded, no line breaks or spaces), or null. §10.2 */
export function fromBase64(b64: string): Uint8Array | null {
  if (b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) return null;
  try {
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** base64url without padding (RFC 4648 §5), as §11.8 uses for keys and signatures. */
export const toBase64Url = (bytes: Uint8Array): string =>
  toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** base64url, padded or not, or null. */
export function fromBase64Url(s: string): Uint8Array | null {
  const t = s.trim();
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(t)) return null;
  const bare = t.replace(/=+$/, "");
  if (bare.length % 4 === 1) return null;
  const b64 = bare.replace(/-/g, "+").replace(/_/g, "/");
  return fromBase64(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
}

export const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
