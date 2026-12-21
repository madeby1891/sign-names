// SPDX-License-Identifier: Apache-2.0
// §11.8 signing a file, §11.9 a changed key or a bad signature: warn, do not replace.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decideCopy,
  exportPrivateKey,
  generateKeys,
  importPrivateKey,
  profileText,
  publicKeyFromJwk,
  signBytes,
  signatureState,
  utf8Encode,
  verifyBytes,
} from "@sign-names/core";
import { example } from "./helpers.ts";

test("§11.8 sign and verify the exact bytes of a profile, with owner.key as ed25519: + base64url", async () => {
  const keys = await generateKeys();
  assert.match(keys.publicKey, /^ed25519:[A-Za-z0-9_-]{43}$/, "the schema's pattern for owner.key");
  const p = example("example.json");
  p.owner.key = keys.publicKey;
  const bytes = utf8Encode(profileText(p));
  const sig = await signBytes(bytes, keys.pair.privateKey);
  assert.match(sig, /^[A-Za-z0-9_-]{86}$/, "64 bytes in base64url, no padding");
  assert.equal(await verifyBytes(bytes, sig, keys.publicKey), true);
  assert.equal(await signatureState(bytes, p, sig), "good");
});

test("§11.8 one changed byte, another key, or a mangled signature does not verify", async () => {
  const keys = await generateKeys();
  const other = await generateKeys();
  const bytes = utf8Encode(profileText(example("example.json")));
  const sig = await signBytes(bytes, keys.pair.privateKey);
  const tampered = bytes.slice();
  tampered[10] = tampered[10]! ^ 1;
  assert.equal(await verifyBytes(tampered, sig, keys.publicKey), false);
  assert.equal(await verifyBytes(bytes, sig, other.publicKey), false);
  assert.equal(await verifyBytes(bytes, sig.slice(1), keys.publicKey), false);
  assert.equal(await verifyBytes(bytes, sig, "ed25519:short"), false);
});

test("§11.8 a writer keeps the keys: a private key can round-trip as JWK when the owner asks", async () => {
  const keys = await generateKeys(true);
  const jwk = await exportPrivateKey(keys.pair.privateKey);
  assert.equal(publicKeyFromJwk(jwk), keys.publicKey);
  const back = await importPrivateKey(jwk);
  const bytes = utf8Encode("{}");
  assert.ok(await verifyBytes(bytes, await signBytes(bytes, back), keys.publicKey));
  await assert.rejects(exportPrivateKey((await generateKeys(false)).pair.privateKey), "not extractable by default");
});

test("§11.9 signatureState: unsigned, missing, good, bad", async () => {
  const keys = await generateKeys();
  const bytes = utf8Encode("{}");
  assert.equal(await signatureState(bytes, { owner: {} }, undefined), "unsigned");
  assert.equal(await signatureState(bytes, { owner: { key: keys.publicKey } }, undefined), "missing");
  assert.equal(await signatureState(bytes, { owner: { key: keys.publicKey } }, "AAAA"), "bad");
});

test("§11.9 a later copy with a different key, no key or a bad signature: warn, and do not replace until the user agrees", () => {
  const k1 = "ed25519:" + "A".repeat(43);
  const k2 = "ed25519:" + "B".repeat(43);
  assert.deepEqual(decideCopy(k1, { key: k1, state: "good" }), { replace: true });
  assert.deepEqual(decideCopy(undefined, { state: "unsigned" }), { replace: true });
  assert.deepEqual(decideCopy(undefined, { key: k1, state: "good" }), { replace: true });
  const w = (held: string | undefined, next: Parameters<typeof decideCopy>[1]) => {
    const d = decideCopy(held, next);
    return d.replace ? "replace" : d.warn;
  };
  assert.equal(w(k1, { key: k2, state: "good" }), "key-changed");
  assert.equal(w(k1, { state: "unsigned" }), "key-removed");
  assert.equal(w(k1, { key: k1, state: "bad" }), "bad-signature");
  assert.equal(w(k1, { key: k1, state: "missing" }), "signature-missing");
  assert.equal(w(undefined, { key: k1, state: "bad" }), "bad-signature", "OPEN: warned even with no key held before");
});
