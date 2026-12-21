// SPDX-License-Identifier: Apache-2.0
// choose(): §6 "Choosing the sign", and §15 "Several sign names".
// One test per numbered rule, named by its section. Read top to bottom, this
// is the executable form of those two sections.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { choose, type Choice, type ChooseRequest, type Sources } from "@sign-names/core";
import { TODAY, entry, example, personal, rec, regional } from "./helpers.ts";

const ask = (req: ChooseRequest, src: Sources): Choice => choose({ today: TODAY, ...req }, src);
const signed = (c: Choice): string | undefined => (c.action === "sign" ? c.record.id : undefined);
/** The record chosen, whether it is signed or (form spelled) spelled. */
const chosen = (c: Choice): string | undefined => (c.action === "ask" ? undefined : c.record?.id);
const rules = (c: Choice): string[] => c.trace.map((s) => s.rule);

// The page's own examples.
const tobias = { profile: example("example-contexts.json") };
const anthony = { profile: example("example-circles.json") };
const mara = { profile: example("example-family.json") };
const firstExample = { profile: example("example.json") };

describe("§6.1 gather: the records that fit", () => {
  const p = personal([rec("sam", "Sam Brook", { aliases: ["Sammy"], self: true })]);
  test("§6.1, §12.8 the written name or an alias matches, after NFC, with capital and small letters alike", () => {
    assert.equal(signed(ask({ name: "sam brook" }, { person: { profile: p } })), "sam");
    assert.equal(signed(ask({ name: "SAMMY" }, { person: { profile: p } })), "sam");
    const e = personal([rec("e", "Ren\u00e9e", { self: true })]);
    assert.equal(signed(ask({ name: "Rene\u0301e" }, { person: { profile: e } })), "e", "composed and decomposed é match");
  });
  test("§12.8 a name that is only similar never matches", () => {
    assert.equal(ask({ name: "Sam" }, { person: { profile: p } }).action, "spell");
    assert.equal(ask({ name: "Sam  Brook" }, { person: { profile: p } }).action, "spell");
  });
  test("§6.1 a record in another sign language, a retired one, a past one, or one not shared with the viewer is left out", () => {
    const c = ask({ name: "Mara", viewer: "community", setting: "friends" }, { person: mara });
    assert.equal(signed(c), "mara");
    assert.ok(c.trace.some((s) => s.rule === "§6.9" && s.text.includes("mara-home")));
    assert.ok(c.trace.some((s) => s.rule === "§6.5" && s.text.includes("mara-bsl")));
  });
  test("§6.1, §15.3 a record whose contexts leave out the setting is left out", () => {
    const c = ask({ name: "Tobias", viewer: "community", setting: "work" }, { person: tobias });
    assert.equal(signed(c), "toby-work");
    assert.ok(c.trace.some((s) => s.rule === "§15.3" && s.text.includes("toby-school")));
  });
});

describe("§6.2 the places, in order, stopping at the first that has one", () => {
  const own = personal([rec("own", "Kai", { self: true, description: "Kai's own sign." })]);
  const note = personal([rec("note", "Kai", { description: "My sign for Kai.", share: "community" })], { owner: { name: "User" } });
  const list = regional("Test Deaf Club", [rec("l", "Kai", { region: "US", publicFigure: true, attestations: [{ by: "Club", role: "community", how: "first-hand", on: "2026-12" }] })]);
  const selfEntry = entry("kai", "self", "Kai", [rec("e", "Kai", { self: true })]);
  const otherEntry = entry("kai-pf", "attested", "Kai", [
    rec("pf", "Kai", { publicFigure: true, attestations: [{ by: "Club", role: "community", how: "first-hand", on: "2026-12" }] }),
  ]);
  const all: Sources = { person: { profile: own }, user: { profile: note }, lists: [{ profile: list }], registers: [{ profile: otherEntry }, { profile: selfEntry }] };
  const v = { viewer: "community", setting: "friends" } as const;

  test("§6.2.1 the person's own profile comes first (§3.3: over anyone else's record for them)", () => {
    const c = ask({ name: "Kai", ...v }, all);
    assert.equal(signed(c), "own");
    assert.equal(c.action === "sign" && c.source.kind, "person");
  });
  test("§6.2.2 then the profile of the user the signer signs for", () => {
    assert.equal(signed(ask({ name: "Kai", ...v }, { ...all, person: undefined })), "note");
  });
  test("§6.2.3 then the person's own register entry with verification self", () => {
    const c = ask({ name: "Kai", ...v }, { ...all, person: undefined, user: undefined });
    assert.equal(signed(c), "e");
    assert.equal(c.action === "sign" && c.source.verification, "self");
  });
  test("§6.2.4 then the regional lists the user picked", () => {
    const c = ask({ name: "Kai", ...v }, { lists: all.lists!, registers: [{ profile: otherEntry }] });
    assert.equal(signed(c), "l");
    assert.equal(c.action === "sign" && c.source.owner, "Test Deaf Club", "§7.2: the app can show who keeps the list");
  });
  test("§6.2.5 then other register entries, with their verification level shown (§16, apps, rule 4)", () => {
    const c = ask({ name: "Kai", ...v }, { registers: [{ profile: otherEntry }] });
    assert.equal(signed(c), "pf");
    assert.equal(c.action === "sign" && c.source.verification, "attested");
  });
  test("§6.2.6 nothing: it fingerspells the written name. An app never makes up a sign (rule 1)", () => {
    const c = ask({ name: "Kai", ...v }, {});
    assert.deepEqual([c.action, c.action === "spell" && c.letters], ["spell", "Kai"]);
  });
});

describe("§6.3 when one place has several", () => {
  const user = (names: ReturnType<typeof rec>[], regions = ["US-MD", "US"]) => ({ profile: personal(names, { regions }) });
  const place = (id: string, more = {}) => rec(id, "Riverbend", { kind: "place", ...more });
  const v = { viewer: "community", setting: "work" } as const;

  test("§6.3 first: the one whose defaultFor names the setting", () => {
    const c = ask({ name: "Riverbend", ...v }, { user: user([place("a", { preferred: true }), place("b", { defaultFor: ["work"] })]) });
    assert.equal(signed(c), "b");
  });
  test("§6.3 then: the one marked preferred", () => {
    assert.equal(signed(ask({ name: "Riverbend", ...v }, { user: user([place("a"), place("b", { preferred: true })]) })), "b");
  });
  test("§6.3 then: the one whose region comes first in the user's regions", () => {
    const u = user([place("a", { region: "US" }), place("b", { region: "US-MD" })]);
    assert.equal(signed(ask({ name: "Riverbend", ...v }, { user: u })), "b");
  });
  test("§6.3 then, for a person's own sign names: the first in the file, the owner's order", () => {
    const own = personal([rec("first", "Ana", { self: true }), rec("second", "Ana", { self: true })]);
    assert.equal(signed(ask({ name: "Ana", ...v }, { person: { profile: own } })), "first");
  });
  test("§6.3 for any other name it asks the user, with the signs that tie", () => {
    const c = ask({ name: "Riverbend", ...v }, { user: user([place("a"), place("b")]) });
    assert.equal(c.action, "ask");
    assert.deepEqual(c.action === "ask" && c.candidates.map((x) => x.record.id), ["a", "b"]);
  });
  test("§6.3 it MUST NOT choose by how common a sign is: three records for one sign do not outvote one", () => {
    const same = { description: "A flat hand over the river." };
    const c = ask({ name: "Riverbend", ...v }, { user: user([place("a", same), place("b", same), place("c", same), place("d")]) });
    assert.equal(c.action, "ask");
  });
});

test("§6.4 to fingerspell, spelling if the record has one: Macy's is M-A-C-Y-S", () => {
  const c = ask({ name: "macy's" }, { user: firstExample });
  assert.deepEqual([c.action, c.action === "spell" && c.letters, c.action === "spell" && c.record?.id], ["spell", "MACYS", "macys"]);
});

test("§6.5 a signer never uses a record from one sign language while signing another", () => {
  const c = ask({ name: "Mara", language: "bfi", viewer: "community", setting: "friends" }, { person: mara });
  assert.equal(signed(c), "mara-bsl");
  const asl = ask({ name: "Mara", language: "ase", viewer: "community", setting: "friends" }, { person: mara });
  assert.equal(signed(asl), "mara");
});

test("§6.6 surnames are spelled: one Mowl's sign is never used for another person with that surname", () => {
  // The user knows Amy Mowl. Asked to sign "Jon Mowl", nothing of Amy's is used.
  const u = personal([rec("amy", "Amy Mowl", { aliases: ["Amy"], share: "community" })], { owner: { name: "User" } });
  const c = ask({ name: "Jon Mowl", viewer: "community", setting: "friends" }, { user: { profile: u } });
  assert.deepEqual([c.action, c.action === "spell" && c.letters], ["spell", "Jon Mowl"]);
  assert.equal(ask({ name: "Mowl", viewer: "community", setting: "friends" }, { user: { profile: u } }).action, "spell");
});

describe("§6.7 the first time, spell the name, then give the sign name", () => {
  test("§6.7 a viewer who may not know it: spell first", () => {
    const c = ask({ name: "Tobias", viewer: "community", setting: "work" }, { person: tobias });
    assert.ok(c.action === "sign" && c.spellFirst && c.letters === "Tobias");
  });
  test("§6.7 after that it MAY use the sign name alone", () => {
    const c = ask({ name: "Tobias", viewer: "community", setting: "work", viewerKnowsSign: true }, { person: tobias });
    assert.ok(c.action === "sign" && !c.spellFirst);
  });
  test("§6.7 is about a person's sign name: a place's sign is not spelled first", () => {
    const u = personal([rec("dl", "Disneyland", { kind: "place" })]);
    const c = ask({ name: "Disneyland", viewer: "community", setting: "friends" }, { user: { profile: u } });
    assert.ok(c.action === "sign" && !c.spellFirst);
  });
});

test("§6.8 a family sign or a homesign is never offered outside the people it is shared with", () => {
  // Mara's homesign for her grandmother: family only.
  const fam = ask({ name: "Grandma", viewer: "family", setting: "family" }, { user: mara });
  assert.equal(signed(fam), "grandma");
  const out = ask({ name: "Grandma", viewer: "community", setting: "friends" }, { user: mara });
  assert.equal(out.action, "spell");
  assert.ok(rules(out).includes("§6.8"));
});

test("§6.9 retired means retired: never signed or offered, even to family", () => {
  const p = personal([rec("old", "Lee", { self: true, status: "retired", share: "private" })]);
  const c = ask({ name: "Lee", viewer: "family", setting: "home" }, { person: { profile: p } });
  assert.equal(c.action, "spell");
  assert.ok(c.trace.some((s) => s.rule === "§6.9"));
});

// ------------------------------------------------------------ §3, §4, §12 limits on sources

test("§3.3 the person's own record wins: when it exists but does not fit, nobody else's record fills in", () => {
  const own = personal([rec("k", "Kai", { self: true, share: "family" })]);
  const note = personal([rec("note", "Kai", { share: "community" })]);
  const c = ask({ name: "Kai", viewer: "community", setting: "friends" }, { person: { profile: own }, user: { profile: note } });
  assert.equal(c.action, "spell");
  assert.ok(rules(c).includes("§3.3"));
});

test("§3.4 an unverified copy is never used to sign a person's sign name", () => {
  const c = ask({ name: "Tobias", viewer: "community", setting: "work" }, { person: { ...tobias, trust: "unverified" } });
  assert.equal(c.action, "spell");
  assert.ok(rules(c).includes("§3.4"));
});

test("§4.5 no copy is used after its expires date, or when fetched more than 30 days ago", () => {
  const expired = { profile: { ...tobias.profile, expires: "2026-12-01" } };
  assert.equal(ask({ name: "Tobias", viewer: "community", setting: "work" }, { person: expired }).action, "spell");
  const stale = { ...tobias, trust: "at-address" as const, fetched: "2026-11-01" };
  assert.equal(ask({ name: "Tobias", viewer: "community", setting: "work" }, { person: stale }).action, "spell");
  const fresh = { ...tobias, trust: "at-address" as const, fetched: "2026-12-01" };
  assert.equal(signed(ask({ name: "Tobias", viewer: "community", setting: "work" }, { person: fresh })), "toby-work");
});

test("§12.4 a source with a version this code does not know is not used", () => {
  const future = { profile: { ...tobias.profile, version: "0.9" as "0.4" } };
  const c = ask({ name: "Tobias", viewer: "community", setting: "work" }, { person: future });
  assert.equal(c.action, "spell");
  assert.ok(rules(c).includes("§12.4"));
});

test("§7.5 when lists hold more than one sign, the signer lets the user see the others and switch", () => {
  const a = regional("North Club", [rec("n", "Mill Street", { kind: "place", region: "US-MD", description: "North sign." })]);
  const b = regional("South Club", [rec("s", "Mill Street", { kind: "place", region: "US", description: "South sign." })]);
  const user = { profile: personal([], { regions: ["US-MD", "US"] }) };
  const c = ask({ name: "Mill Street", viewer: "community", setting: "community" }, { user, lists: [{ profile: b }, { profile: a }] });
  assert.equal(signed(c), "n", "§6.3: the region first in the user's regions");
  assert.deepEqual(c.action === "sign" && c.others.map((o) => o.record.id), ["s"]);
});

// ------------------------------------------------------------ §15

describe("§15 several sign names", () => {
  test("§15.3 a record with contexts is signed only in those settings; one without is used wherever share allows", () => {
    assert.equal(signed(ask({ name: "Tobias", viewer: "community", setting: "school" }, { person: tobias })), "toby-school");
    const p = personal([rec("x", "Ivy", { self: true, share: "community" })]);
    assert.equal(signed(ask({ name: "Ivy", viewer: "community", setting: "work" }, { person: { profile: p } })), "x");
  });

  test("§15.7 a past record (with until) is never signed as the name in use", () => {
    const c = ask({ name: "Tobias", language: "fsl", viewer: "community", setting: "friends" }, { person: tobias });
    assert.equal(c.action, "spell");
    assert.ok(c.trace.some((s) => s.rule === "§15.7" && s.text.includes("toby-lsf")));
  });

  test("§15.9 a person's own names: defaultFor for the setting, then preferred, then the first in the file", () => {
    assert.equal(signed(ask({ name: "Tobias", viewer: "family", setting: "home" }, { person: tobias })), "toby-home");
    assert.equal(signed(ask({ name: "Tobias", viewer: ["family", "community"], setting: "friends" }, { person: tobias })), "toby-school");
    const p = personal([rec("a", "Ana", { self: true }), rec("b", "Ana", { self: true, preferred: true })]);
    assert.equal(signed(ask({ name: "Ana", viewer: "community", setting: "work" }, { person: { profile: p } })), "b");
  });

  test("§15.10 setting or viewer not known: public only, spelled first. Tobias with a stranger is T-O-B-I-A-S, then T-W", () => {
    for (const req of [{}, { setting: "work" as const }, { viewer: "family" as const }]) {
      const c = ask({ name: "Tobias", ...req }, { person: tobias });
      assert.equal(signed(c), "toby-work");
      assert.ok(c.action === "sign" && c.spellFirst);
      assert.ok(rules(c).includes("§15.10"));
    }
  });

  test("§15.10 if no record fits the public, it spells and stops there", () => {
    const p = personal([rec("x", "Ivy", { self: true, share: "community" })]);
    assert.equal(ask({ name: "Ivy" }, { person: { profile: p } }).action, "spell");
  });

  test("§15.11 signing about someone else: the family name to family, and to anyone else the public name or spelling", () => {
    // The user holds Tobias's profile as he shared it with family.
    const fam = ask({ name: "Toby", viewer: "family", setting: "family" }, { person: tobias });
    assert.equal(signed(fam), "toby-home");
    const other = ask({ name: "Tobias", viewer: "community", setting: "community" }, { person: tobias });
    assert.equal(signed(other), "toby-work");
  });

  test("§15.12 a person's other sign names are never offered as a list", () => {
    const c = ask({ name: "Tobias", viewer: ["family", "community"], setting: "friends" }, { person: tobias });
    assert.ok(c.action === "sign" && c.others.length === 0);
  });

  test("§15.13 a name one circle uses (Mowl) is used only where that circle is the audience", () => {
    // The page: "An app used among his close friends may call him M-O-W-L." Mowl is a spelled name.
    const among = ask({ name: "Mowl", viewer: "community", setting: "friends", circle: "My close friends" }, { person: anthony });
    assert.deepEqual([chosen(among), among.action, among.action === "spell" && among.letters], ["mowl", "spell", "MOWL"]);
    // The page: "An app used anywhere else, or with people it cannot place, uses Anthony."
    const elsewhere = ask({ name: "Mowl", viewer: "community", setting: "friends", circle: "People at work" }, { person: anthony });
    assert.equal(signed(elsewhere), "anthony");
    const unknown = ask({ name: "Mowl" }, { person: anthony });
    assert.equal(signed(unknown), "anthony");
  });

  test("§15.13 a mixed audience gets what the public would get", () => {
    const c = ask({ name: "Mowl", viewer: "community", setting: "friends", circle: "My close friends", mixed: true }, { person: anthony });
    assert.equal(signed(c), "anthony");
    assert.ok(rules(c).includes("§15.13"));
  });

  test("§15.14 records belong to people, not names: one user's Mowl note never stands in for another person", () => {
    // The user's own note calls their friend Mowl. With no person's profile given, that note is the user's word.
    const u = personal([rec("m", "Mowl", { share: "community", circle: "My friends", circleOnly: true })], { owner: { name: "User" } });
    const there = ask({ name: "Mowl", viewer: "community", setting: "friends", circle: "My friends" }, { user: { profile: u } });
    assert.equal(signed(there), "m");
    // But when the named person's own profile is given and has Mowl, theirs decides (§3.3), not the note.
    const theirs = ask({ name: "Mowl", viewer: "community", setting: "friends", circle: "My friends" }, { person: anthony, user: { profile: u } });
    assert.notEqual(signed(theirs), "m");
  });

  test("§15.15 a name that could mean more than one person is used for none of them", () => {
    // With the person's profile: fall back to their own name for the setting.
    const c = ask({ name: "Mowl", viewer: "community", setting: "friends", circle: "My close friends", ambiguous: true }, { person: anthony });
    assert.equal(signed(c), "anthony");
    // Without it: not even spelled. The user is asked who is meant.
    const none = ask({ name: "Mowl", viewer: "community", setting: "friends", ambiguous: true }, {});
    assert.deepEqual([none.action, none.action === "ask" && none.candidates.length], ["ask", 0]);
  });

  test("§15.16 a name with selfUse false is never used when the owner introduces themself, even among its circle", () => {
    const c = ask({ introduction: true, viewer: "community", setting: "friends", circle: "My close friends" }, { user: anthony });
    assert.equal(signed(c), "anthony");
    assert.ok(c.trace.some((s) => s.rule === "§15.16" && s.text.includes("mowl")));
  });

  test("§15.17 introductions: MY NAME A-N-T-H-O-N-Y, A-A", () => {
    const c = ask({ introduction: true, viewer: "community", setting: "work", viewerKnowsSign: true }, { user: anthony });
    assert.ok(c.action === "sign");
    assert.deepEqual([c.record.id, c.letters, c.spellFirst], ["anthony", "ANTHONY", true]);
  });

  test("§15.17 in a sign language the owner has no record for, it spells and gives no sign name", () => {
    const c = ask({ introduction: true, language: "bfi", viewer: "community", setting: "work" }, { user: anthony });
    assert.deepEqual([c.action, c.action === "spell" && c.letters], ["spell", "Anthony Mowl"]);
  });
});
