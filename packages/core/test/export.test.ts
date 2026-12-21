// SPDX-License-Identifier: Apache-2.0
// exportFor: §11.2 a copy with only the chosen share levels; §4.2 the rest left out; §12.5 x- fields kept.

import assert from "node:assert/strict";
import { test } from "node:test";
import { exportFor, profileText, sharesIn, validate } from "@sign-names/core";
import { example } from "./helpers.ts";

test("§11.2, §4.2 a copy for one share level holds only the records at that level", () => {
  const p = example("example-family.json");
  assert.deepEqual(sharesIn(p), ["private", "family", "community", "public"]);
  const pub = exportFor(p, ["public"]);
  assert.deepEqual(pub.names.map((r) => r.id), ["mara"]);
  const fam = exportFor(p, ["public", "family"]);
  assert.deepEqual(fam.names.map((r) => r.id), ["mara", "grandma", "cabin"]);
  assert.ok(validate(pub).ok && validate(fam).ok, "each copy is itself a good file");
});

test("§6.9 a retired record is private, so it leaves only in a copy that includes private", () => {
  const p = example("example-family.json");
  assert.ok(!exportFor(p, ["public", "family", "community"]).names.some((r) => r.status === "retired"));
  assert.ok(exportFor(p, ["private"]).names.some((r) => r.id === "mara-home"));
});

test("§12.5 x- fields stay, on the profile and on each record kept; §5.4 terms stays", () => {
  const p = example("example-circles.json");
  (p.names[0] as Record<string, unknown>)["x-tracks"] = { v: 1, takes: [] };
  const c = exportFor(p, ["public"]);
  assert.equal(c["x-note"], p["x-note"]);
  assert.deepEqual((c.names[0] as Record<string, unknown>)["x-tracks"], { v: 1, takes: [] });
  assert.equal(c.terms, p.terms);
});

test("exportFor never changes the profile it is given", () => {
  const p = example("example-family.json");
  const before = profileText(p);
  exportFor(p, ["public"]).names.push(p.names[0]!);
  assert.equal(profileText(p), before);
});

test("§1.1 profileText writes no byte order mark and ends with a new line", () => {
  const t = profileText(example("example.json"));
  assert.ok(!t.startsWith("\uFEFF") && t.endsWith("}\n"));
});
