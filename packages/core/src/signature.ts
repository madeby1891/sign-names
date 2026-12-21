// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// §11.8 and §11.9: signing a file. An Ed25519 signature (RFC 8032) over the
// exact bytes of the profile file, in base64url, in `sign-names.json.sig`
// beside it. The public key goes in `owner.key` as `ed25519:` and the key in
// base64url. Uses WebCrypto (`crypto.subtle`): Node >= 20, and current
// Chrome, Edge, Firefox and Safari.

import { fromBase64Url, toBase64Url } from "./bytes.js";
import type { Profile } from "./types.js";

const ALG = { name: "Ed25519" } as const;
const PREFIX = "ed25519:";

const subtle = (): SubtleCrypto => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error("WebCrypto is not available here. A browser needs a secure context (https or localhost).");
  return s;
};

const buf = (b: Uint8Array): ArrayBuffer => b.slice().buffer as ArrayBuffer;

export type Keys = {
  /** `ed25519:` and the public key in base64url: the value for `owner.key`. */
  publicKey: string;
  pair: CryptoKeyPair;
};

/**
 * Make a key pair. §11.8: a writer MUST NOT make an owner handle keys by hand,
 * so an app makes and keeps them. `extractable` false keeps the private key
 * inside WebCrypto: it can sign, and can never be read out.
 */
export async function generateKeys(extractable = false): Promise<Keys> {
  const pair = (await subtle().generateKey(ALG, extractable, ["sign", "verify"])) as CryptoKeyPair;
  return { publicKey: await publicKeyText(pair.publicKey), pair };
}

/** A public CryptoKey as `ed25519:` + base64url. */
export async function publicKeyText(key: CryptoKey): Promise<string> {
  const raw = new Uint8Array(await subtle().exportKey("raw", key));
  return PREFIX + toBase64Url(raw);
}

/** The private key as a JWK, for an owner who asks to keep it in a file. Needs an extractable key. */
export async function exportPrivateKey(key: CryptoKey): Promise<JsonWebKey> {
  return subtle().exportKey("jwk", key);
}

/** A private key back from its JWK. */
export async function importPrivateKey(jwk: JsonWebKey, extractable = false): Promise<CryptoKey> {
  return subtle().importKey("jwk", jwk, ALG, extractable, ["sign"]);
}

/** The public key from a JWK of the private key (its `x`). */
export function publicKeyFromJwk(jwk: JsonWebKey): string {
  if (jwk.kty !== "OKP" || jwk.crv !== "Ed25519" || typeof jwk.x !== "string") throw new Error("Not an Ed25519 key.");
  return PREFIX + jwk.x;
}

/** Sign the exact bytes of a profile file. Returns the text of the `.sig` file: the signature in base64url. */
export async function signBytes(bytes: Uint8Array, privateKey: CryptoKey): Promise<string> {
  const sig = new Uint8Array(await subtle().sign(ALG, privateKey, buf(bytes)));
  return toBase64Url(sig);
}

/** Does `signature` (the `.sig` file's text) match these exact bytes and this `owner.key`? False for anything malformed. */
export async function verifyBytes(bytes: Uint8Array, signature: string, ownerKey: string): Promise<boolean> {
  if (!ownerKey.startsWith(PREFIX)) return false;
  const raw = fromBase64Url(ownerKey.slice(PREFIX.length));
  const sig = fromBase64Url(signature);
  if (!raw || raw.length !== 32 || !sig || sig.length !== 64) return false;
  try {
    const key = await subtle().importKey("raw", buf(raw), ALG, false, ["verify"]);
    return await subtle().verify(ALG, key, buf(sig), buf(bytes));
  } catch {
    return false;
  }
}

/** What a copy's signature says. */
export type SignatureState = "good" | "bad" | "missing" | "unsigned";

/**
 * The state of a copy: `unsigned` (no `owner.key`), `missing` (a key but no
 * `.sig`), `good` or `bad`. `profile` is the copy parsed from `bytes`.
 */
export async function signatureState(
  bytes: Uint8Array,
  profile: Pick<Profile, "owner">,
  signature: string | undefined,
): Promise<SignatureState> {
  const key = profile.owner.key;
  if (!key) return "unsigned";
  if (signature === undefined) return "missing";
  return (await verifyBytes(bytes, signature, key)) ? "good" : "bad";
}

export type CopyDecision =
  | { replace: true }
  | {
      replace: false;
      /** Warn the user and keep the copy held until they agree (§11.9). */
      warn: "key-changed" | "key-removed" | "bad-signature" | "signature-missing";
      message: string;
    };

/**
 * §11.9: may a later copy replace the one held? An app that has seen a key for
 * an owner MUST warn the user when a later copy has a different key, no key or
 * a bad signature, and MUST NOT replace the copy it holds until the user agrees.
 *
 * `heldKey` is the key of the copy held, if any. Pure: no crypto here.
 */
export function decideCopy(heldKey: string | undefined, next: { key?: string; state: SignatureState }): CopyDecision {
  const warn = (w: Exclude<CopyDecision, { replace: true }>["warn"], message: string): CopyDecision => ({
    replace: false,
    warn: w,
    message,
  });
  if (heldKey !== undefined) {
    if (!next.key) return warn("key-removed", "The new copy has no key, and the copy you hold had one.");
    if (next.key !== heldKey) return warn("key-changed", "The new copy has a different key from the copy you hold.");
  }
  if (next.state === "bad") return warn("bad-signature", "The new copy's signature does not match the file.");
  // OPEN: §11.9 names "a bad signature" but not a key with no `.sig` beside it, nor a first copy
  // with a bad signature and no key held before. This code warns in both cases: the file says it
  // is signed and cannot show it.
  if (next.state === "missing") return warn("signature-missing", "The new copy has a key but no signature file.");
  return { replace: true };
}
