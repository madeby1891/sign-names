// SPDX-License-Identifier: Apache-2.0
// validate and readProfile: §1 (the file), §2 (a record), §12 (versions), §13 (bad files).

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import {
  LIMITS,
  duplicateKey,
  readProfile,
  validate,
  validateRegisterFile,
  versionFor,
  type Profile,
} from "@sign-names/core";
import { ROOT, TODAY, example, personal, rec } from "./helpers.ts";

const EX = ROOT + "examples/";
const profileFiles = [
  ...readdirSync(EX).filter((f) => f.endsWith(".json")),
  ...readdirSync(EX + "example-register/entries").map((f) => `example-register/entries/${f}`),
];

for (const f of profileFiles)
  test(`§1.2 every published example is a good file: ${f}`, () => {
    const r = readProfile(readFileSync(EX + f), { today: TODAY });
    assert.ok(r.ok, JSON.stringify(!r.ok && r.problems));
    assert.deepEqual(r.warnings, []);
  });

for (const f of ["register", "index", "log"])
  test(`§16 (the files) rule 2: the example register's ${f}.json is valid against register.schema.json`, () => {
    const r = validateRegisterFile(JSON.parse(readFileSync(`${EX}example-register/${f}.json`, "utf8")));
    assert.deepEqual(r, { ok: true, file: f });
  });

test("each example says the version it was published with", () => {
  const v = (f: string) => example(f).version;
  assert.equal(v("example.json"), "0.3");
  assert.equal(v("example-family.json"), "0.2");
  assert.equal(v("example-regional.json"), "0.2");
  assert.equal(v("example-contexts.json"), "0.3");
  assert.equal(v("example-circles.json"), "0.4");
});

// ------------------------------------------------------------ bad files, and why

const base = (): Profile => example("example.json");
const edit = (f: (p: Record<string, any>) => void): Profile => {
  const p = JSON.parse(JSON.stringify(base()));
  f(p);
  return p;
};

/** Each row: a broken copy, the rule it breaks, and words the reason must contain. */
const bad: [string, unknown, string, RegExp][] = [
  ["the top level is an array", [], "§1.1", /not an object/],
  ["the standard is not named", edit((p) => (p.standard = "https://example.org/")), "§1", /does not name the standard/],
  ["draft 0.1", edit((p) => (p.version = "0.1")), "§2.4", /0\.1 file is not a valid 0\.2/],
  ["a version this code was not built for", edit((p) => (p.version = "0.5")), "§12.4", /0\.5.*nothing in it is used/],
  ["a version from 1.0 on", edit((p) => (p.version = "1.0")), "§12.4", /1\.0/],
  ["two records with one id", edit((p) => (p.names[1].id = p.names[0].id)), "§2", /same id/],
  ["a register's index passed as a profile", JSON.parse(readFileSync(EX + "example-register/index.json", "utf8")), "§16", /index file of a public register/],
  ["top-level training true (§5.2)", edit((p) => (p.training = true)), "schema", /training/],
  ["no terms (§5.4)", edit((p) => delete p.terms), "schema", /needs terms/],
  ["a field the standard does not have", edit((p) => (p.names[0].colour = "red")), "schema", /does not have: colour/],
  ["a sign with neither description nor motion (§2.1)", edit((p) => delete p.names[0].description), "schema", /description or its motion/],
  ["an initialized sign without letters", edit((p) => delete p.names[0].letters), "schema", /which letters/],
  ["a retired record that is not private (§6.9)", edit((p) => Object.assign(p.names[0], { status: "retired", preferred: false })), "schema", /retired sign stays private/],
  [
    "another person's sign name made public without consent (§3.2)",
    edit((p) => p.names.push({ id: "jo", name: "Jo", kind: "person", form: "other", description: "A J.", share: "public" })),
    "schema",
    /unless that person agreed/,
  ],
  [
    "a child's record made public (§3.6)",
    edit((p) => Object.assign(p, { owner: { name: "Kid", minor: true }, steward: { name: "Parent", role: "guardian" } })),
    "schema",
    /child's records are never public/,
  ],
  ["circleOnly in a file that says 0.3 (§12.2)", edit((p) => Object.assign(p.names[2], { circle: "Me", circleOnly: true })), "schema", /new in 0\.4/],
  [
    "a circle-only name shared as public (§2 table)",
    edit((p) => Object.assign(p, { version: "0.4" }) && Object.assign(p.names[1], { circle: "Friends", circleOnly: true })),
    "schema",
    /one circle uses/,
  ],
  [
    "a name the owner never introduces themself with, marked preferred",
    edit((p) => Object.assign(p, { version: "0.4" }) && Object.assign(p.names[0], { selfUse: false })),
    "schema",
    /never their preferred name/,
  ],
  [
    "a motion with both data and href (§10.1)",
    edit((p) => (p.names[0].motion = { data: "AAAA", href: "a.json", format: "https://avatarwhosigns.com/build/motion/", sha256: "0".repeat(64), bytes: 3 })),
    "schema",
    /exactly one/,
  ],
  ["a 0.2 file that uses contexts, new in 0.3 (§12.2)", edit((p) => Object.assign(p, { version: "0.2" }) && (p.names[0].contexts = ["work"])), "schema", /does not have: contexts/],
  ["more than 5,000 records (§1.3)", edit((p) => (p.names = Array.from({ length: LIMITS.records + 1 }, (_, i) => ({ ...p.names[1], id: `r${i}` })))), "schema", /more than 5000/],
  [
    "a regional list record with no region (§7.1)",
    edit((p) => { const r = example("example-regional.json") as any; delete r.names[0].region; Object.assign(p, r); }),
    "schema",
    /regional list/,
  ],
];

for (const [what, json, rule, words] of bad)
  test(`a bad file is refused for the right reason: ${what}`, () => {
    const v = validate(json, { today: TODAY });
    assert.equal(v.ok, false);
    if (v.ok) return;
    assert.equal(v.problems[0]!.rule, rule, JSON.stringify(v.problems[0]));
    assert.match(v.problems.map((p) => p.message).join(" "), words);
  });

// ------------------------------------------------------------ reading bytes

const text = readFileSync(EX + "example.json", "utf8");

test("§1.1 a reader skips a byte order mark and does not refuse the file for it", () => {
  const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(text)]);
  assert.ok(readProfile(bom).ok);
  assert.ok(readProfile("\uFEFF" + text).ok);
});

test("§1.1 bytes that are not UTF-8 are a bad file", () => {
  const r = readProfile(new Uint8Array([0x7b, 0xff, 0x7d]));
  assert.ok(!r.ok && r.problems[0]!.rule === "§1.1");
});

test("§13.2 text that is not JSON is a bad file", () => {
  const r = readProfile("{ names: [] }");
  assert.ok(!r.ok && /not JSON/.test(r.problems[0]!.message));
});

test("§13.2, §13.3 the same key twice in one object is a bad file, though JSON.parse says nothing", () => {
  const twice = text.replace('"version": "0.3",', '"version": "0.3",\n  "version": "0.3",');
  assert.doesNotThrow(() => JSON.parse(twice));
  const r = readProfile(twice);
  assert.ok(!r.ok && /"version" twice/.test(r.problems[0]!.message));
  assert.equal(duplicateKey('{"a":{"b":1,"c":{"b":2}},"d":[{"a":1},{"a":2}]}'), null, "the same key in different objects is fine");
  assert.equal(duplicateKey('{"a\\"b":1,"a\\"b":2}'), 'a"b', "escaped quotes in keys");
});

test("§1.3 a file over 8 MiB is refused before it is parsed", () => {
  const r = readProfile(new Uint8Array(LIMITS.profileBytes + 1));
  assert.ok(!r.ok && r.problems[0]!.rule === "§1.3");
});

test("§12.5 x- fields are allowed anywhere the schema allows them, and do not make a bad file", () => {
  const p = edit((q) => {
    q["x-app"] = { any: "thing" };
    q.names[0]["x-tracks"] = { v: 1, takes: [] };
    q.owner["x-note"] = "kept";
  });
  assert.ok(validate(p).ok);
});

test("§4.5 a file past its expires date is still a good file: it is marked expired, and no app signs from it", () => {
  const p = edit((q) => (q.expires = "2026-01-01"));
  const v = validate(p, { today: TODAY });
  assert.ok(v.ok && v.expired);
  const fresh = validate(edit((q) => (q.expires = "2027-01-01")), { today: TODAY });
  assert.ok(fresh.ok && !fresh.expired);
});

test("§2.3 and §15.6 two preferred records for one name, or two defaults for one setting, are warnings, not errors", () => {
  const p = personal([
    rec("a", "Sam", { self: true, preferred: true, defaultFor: ["work"] }),
    rec("b", "Sam", { self: true, preferred: true, defaultFor: ["work"] }),
  ]);
  const v = validate(p);
  assert.ok(v.ok);
  assert.deepEqual(v.warnings.map((w) => w.rule), ["§2.3", "§15.6"]);
});

test("§12.2 versionFor: the lowest version a writer may write", () => {
  const p = (names: any[], owner: any = { name: "X" }) => ({ ...base(), owner, names }) as Profile;
  const plain = rec("a", "Sam", { self: true });
  assert.equal(versionFor(p([plain])), "0.2");
  assert.equal(versionFor(p([plain], {})), "0.3", "no owner name: 0.3 may leave it out, 0.2 may not");
  assert.equal(versionFor(p([{ ...plain, contexts: ["work"] }])), "0.3");
  assert.equal(versionFor(p([{ ...plain, form: "lexicalized", letters: "SAM" }])), "0.3");
  assert.equal(versionFor(p([{ ...plain, selfUse: false }])), "0.4");
  assert.equal(versionFor(p([{ ...plain, circle: "C", circleOnly: true, share: "community" }])), "0.4");
});
