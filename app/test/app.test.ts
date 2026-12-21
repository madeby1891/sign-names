// SPDX-License-Identifier: Apache-2.0
// My Sign Names: the non-DOM modules, and the page's promises (no inline script, no outside requests but the camera's).

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { choose, validate, type Frame, type Point, type Profile } from "@sign-names/core";
import { ruleLink, verdict } from "../src/explain.ts";
import {
  blankRecord,
  bringIn,
  check,
  groupOf,
  newId,
  newProfile,
  openFile,
  parseRegions,
  putRecord,
  recordProblems,
  retire,
  shareChoices,
  tidy,
} from "../src/model.ts";
import { agreeShowings, trackFromFrames, tryShowing } from "../src/training.ts";
import { spaced } from "../src/words.ts";

const APP = fileURLToPath(new URL("../", import.meta.url));
const EX = fileURLToPath(new URL("../../examples/", import.meta.url));
const enc = (s: string) => new TextEncoder().encode(s);

test("a new profile is a good file: no owner name is made up (§1 table), it starts empty and says 0.3", () => {
  const p = newProfile({ language: "ase", regions: ["US"] });
  assert.ok(validate(p).ok);
  assert.deepEqual(p.owner, {});
  assert.equal(p.version, "0.3");
  const named = newProfile({ ownerName: "Sam" });
  assert.equal(named.version, "0.2", "§12.2: nothing new is used, so the lowest version");
});

test("§3.6 a child's profile names a guardian, and its records are never offered as public", () => {
  const p = newProfile({ ownerName: "Kid", minor: { guardian: "Parent" } });
  assert.ok(validate(p).ok);
  const r = { ...blankRecord("self"), name: "Kid" };
  assert.equal(shareChoices(r, p).find((c) => c.share === "public")!.allowed, false);
});

test("§3.2 a record about another person starts private, and is public only with their yes or as a public figure", () => {
  const p = newProfile({ ownerName: "Me" });
  const r = { ...blankRecord("people"), name: "Jo", form: "other" as const, description: "A J on the chin." };
  assert.equal(r.share, "private");
  const pub = (x: typeof r) => shareChoices(x, p).find((c) => c.share === "public")!;
  assert.equal(pub(r).allowed, false);
  assert.equal(pub({ ...r, subjectConsent: true }).allowed, true);
  assert.equal(pub({ ...r, publicFigure: true }).allowed, true);
  assert.deepEqual(recordProblems({ ...r, share: "public" }, p), ["Only if they agreed, or they are a public figure."]);
});

test("§6.9 retiring keeps the record, makes it private, and drops preferred and defaults", () => {
  let p = newProfile({ ownerName: "Mara" });
  p = putRecord(p, { ...blankRecord("self"), name: "Mara", form: "other", description: "Old sign.", share: "public", preferred: true, defaultFor: ["home"] });
  p = retire(p, p.names[0]!.id, undefined, "2026-12-21");
  const r = p.names[0]!;
  assert.deepEqual([r.status, r.share, r.preferred, r.defaultFor, r.retiredOn], ["retired", "private", undefined, undefined, "2026-12-21"]);
  assert.deepEqual(check(p), []);
  assert.equal(shareChoices(r, p).filter((c) => c.allowed).length, 1, "only private is offered");
});

test("§2.1 a sign needs its description; a spelled name does not. The app never fills one in (§8.4)", () => {
  const p = newProfile({ ownerName: "Me" });
  const r = { ...blankRecord("places"), name: "Riverbend", form: "descriptive" as const };
  assert.match(recordProblems(r, p).join(" "), /Describe the sign/);
  assert.deepEqual(recordProblems({ ...r, form: "spelled" }, p), []);
  assert.equal(tidy({ ...r, form: "spelled" }).description, undefined);
});

test("§15.13, §15.16 tidy: a circle-only name never names public; a name not used to introduce oneself is not preferred", () => {
  const r = tidy({ ...blankRecord("self"), name: "Mowl", form: "spelled", circle: "Close friends", circleOnly: true, contexts: ["friends", "public"], defaultFor: ["public"], selfUse: false, preferred: true, share: "community" });
  assert.deepEqual([r.contexts, r.defaultFor, r.preferred, r.selfUse], [["friends"], undefined, undefined, false]);
  const p = putRecord(newProfile({ ownerName: "A" }), r);
  assert.deepEqual(check(p), []);
  assert.equal(p.version, "0.4", "§12.2: a file that uses selfUse or circleOnly says 0.4");
});

test("records are filed in four groups; ids are stable and never clash", () => {
  assert.equal(groupOf({ kind: "person", self: true }), "self");
  assert.equal(groupOf({ kind: "person" }), "people");
  assert.equal(groupOf({ kind: "place" }), "places");
  assert.equal(groupOf({ kind: "word" }), "things");
  assert.equal(newId("Renée Ö'Brien", new Set()), "renee-o-brien");
  assert.equal(newId("Sam", new Set(["sam", "sam-2"])), "sam-3");
});

test("regions are codes such as US or US-MD", () => {
  assert.deepEqual(parseRegions("us, US-md  ca"), { ok: true, regions: ["US", "US-MD", "CA"] });
  assert.deepEqual(parseRegions("USA"), { ok: false, bad: "USA" });
});

test("open a file: a bad file is refused in plain words; a good one never overwrites without a yes", () => {
  assert.ok(!openFile(null, enc("{}")).ok);
  const reg = openFile(null, readFileSync(EX + "example-regional.json"));
  assert.ok(!reg.ok && /regional list/.test(reg.problems[0]!.message));
  const fam = JSON.parse(readFileSync(EX + "example-family.json", "utf8")) as Profile;
  const mine = { ...fam, names: [{ ...fam.names[0]!, description: "My own words." }] };
  const r = openFile(mine, readFileSync(EX + "example-family.json"));
  assert.ok(r.ok);
  assert.equal(r.incoming.clashes.length, 1);
  const kept = bringIn(mine, [r.incoming.clashes[0]!.incoming, ...r.incoming.fresh], new Set());
  assert.equal(kept.names[0]!.description, "My own words.", "no yes: not replaced");
  const replaced = bringIn(mine, [r.incoming.clashes[0]!.incoming], new Set([fam.names[0]!.id]));
  assert.equal(replaced.names[0]!.description, fam.names[0]!.description);
});

test("the panel's words: a result in plain words, and each rule links to its section on the page", () => {
  const p = JSON.parse(readFileSync(EX + "example-circles.json", "utf8")) as Profile;
  const v = verdict(choose({ name: "Anthony", today: "2026-12-21" }, { user: { profile: p } }));
  assert.equal(v.headline, "Spell A-N-T-H-O-N-Y, then sign the name.");
  assert.equal(ruleLink("§15.10"), "https://avatarwhosigns.com/build/sign-names/#s15");
  assert.equal(spaced("Macy's"), "M-A-C-Y-S");
});

test("show your sign: two showings are kept, a third is checked, all without the camera", () => {
  const sh: [Point, Point] = [{ x: 0.62, y: 0.55, z: 0 }, { x: 0.38, y: 0.55, z: 0 }];
  const showing = (y0: number, ms: number): Frame[] =>
    Array.from({ length: Math.floor(ms / 33) }, (_, i) => {
      const y = y0 + 0.03 * Math.sin((i * 33 * Math.PI * 4) / ms);
      const world = Array.from({ length: 21 }, (_, k) => ({ x: (k % 5) * 0.01, y: -Math.floor(k / 5) * 0.02, z: 0 }));
      return { t: i * 33, aspect: 4 / 3, shoulders: sh, hands: [{ image: world.map((p) => ({ x: 0.5 + p.x, y: y + p.y, z: 0 })), world }] };
    });
  const a = trackFromFrames(showing(0.3, 1400));
  const b = trackFromFrames(showing(0.3, 1600));
  assert.ok(a.ok && b.ok && agreeShowings(a.track, b.track));
  assert.ok(tryShowing([a.track, b.track], trackFromFrames(showing(0.3, 1000)).track).ok);
  assert.ok(!tryShowing([a.track, b.track], trackFromFrames(showing(0.75, 1400)).track).ok);
  assert.equal(trackFromFrames([]).ok, false);
});

test("the page has no inline script and no inline event handler (CSP script-src 'self')", () => {
  const html = readFileSync(APP + "index.html", "utf8");
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    assert.match(m[1]!, /\bsrc=/, "every script has a src");
    assert.equal(m[2]!.trim(), "", "and no body");
  }
  assert.doesNotMatch(html, /\son[a-z]+=/i);
  const src = readdirSync(APP + "src").map((f) => readFileSync(APP + "src/" + f, "utf8")).join("\n");
  assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/, "§13.1: text is never treated as HTML or code");
});

test("the only outside addresses the app can reach are the camera models in config.js", async () => {
  const src = readdirSync(APP + "src").map((f) => readFileSync(APP + "src/" + f, "utf8")).join("\n");
  assert.doesNotMatch(src, /https?:\/\/(?!avatarwhosigns\.com\/build\/)/, "no hard-coded hosts in the app's code");
  const cfg = (await import(APP + "config.js")).default as { camera: Record<string, unknown> & { downloads: unknown[] } };
  const hosts = new Set(["module", "wasm", "handModel", "poseModel"].map((k) => new URL(cfg.camera[k] as string).host));
  assert.deepEqual([...hosts].sort(), ["cdn.jsdelivr.net", "storage.googleapis.com"]);
  assert.equal(cfg.camera.downloads.length, 4, "the owner is told about each download before the camera starts");
});
