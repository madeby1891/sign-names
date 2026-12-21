// SPDX-License-Identifier: Apache-2.0
// The sign-names command, run in-process.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { run } from "@sign-names/cli";

const EX = fileURLToPath(new URL("../../../examples/", import.meta.url));
async function sn(...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(argv, { out: (s) => out.push(s), err: (s) => err.push(s) });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("validate: the examples are good, a broken copy is bad, with its rule", async () => {
  const ok = await sn("validate", EX + "example.json", EX + "example-register/index.json");
  assert.equal(ok.code, 0, ok.out);
  const dir = mkdtempSync(join(tmpdir(), "sn-"));
  const bad = join(dir, "bad.json");
  writeFileSync(bad, readFileSync(EX + "example.json", "utf8").replace('"0.3"', '"0.9"'));
  const r = await sn("validate", bad);
  assert.equal(r.code, 1);
  assert.match(r.out, /BAD .*\n.*§12\.4/);
});

test("choose: Mowl among his close friends, and elsewhere", async () => {
  const among = await sn("choose", "--name", "Mowl", "--person", EX + "example-circles.json", "--viewer", "community", "--setting", "friends", "--circle", "My close friends", "--today", "2026-12-21");
  assert.match(among.out, /^SPELL M-O-W-L/);
  const elsewhere = await sn("choose", "--name", "Mowl", "--person", EX + "example-circles.json", "--json", "--today", "2026-12-21");
  const c = JSON.parse(elsewhere.out);
  assert.deepEqual([c.action, c.record.id, c.spellFirst], ["sign", "anthony", true]);
});

test("choose: usage errors exit 2", async () => {
  assert.equal((await sn("choose", "--profile", EX + "example.json")).code, 2);
  assert.equal((await sn("choose", "--name", "X", "--setting", "moon")).code, 2);
  assert.equal((await sn("nonsense")).code, 2);
});

test("export --share public prints a good copy with only public records", async () => {
  const r = await sn("export", "--share", "public", EX + "example-family.json");
  const p = JSON.parse(r.out);
  assert.deepEqual(p.names.map((x: { share: string }) => x.share), ["public"]);
});

test("keygen, sign, verify; then one changed byte fails", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sn-"));
  const key = join(dir, "k.key.json");
  const file = join(dir, "sign-names.json");
  copyFileSync(EX + "example.json", file);
  assert.equal((await sn("keygen", "--out", key)).code, 0);
  assert.equal(statSync(key).mode & 0o077, 0, "the key file is readable by its owner only");
  assert.equal((await sn("keygen", "--out", key)).code, 2, "never overwrites a key without --force");
  const s = await sn("sign", "--key", key, file);
  assert.equal(s.code, 0, s.err);
  assert.match(readFileSync(file, "utf8"), /"key": "ed25519:/);
  assert.equal((await sn("verify", file)).code, 0);
  writeFileSync(file, readFileSync(file, "utf8").replace("Mars", "Mart"));
  const v = await sn("verify", file);
  assert.deepEqual([v.code, /^BAD/.test(v.out)], [1, true]);
});
