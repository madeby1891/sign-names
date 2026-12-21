// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// My Sign Names: the profile and its records, with the standard's rules for a
// writer. Pure: no DOM, no storage. Tested in Node (app/test).

import {
  STANDARD,
  TERMS,
  readProfile,
  today,
  validate,
  versionFor,
  type Context,
  type Kind,
  type Note,
  type Profile,
  type Share,
  type SignRecord,
} from "../../packages/core/src/index.js";

export type GroupId = "self" | "people" | "places" | "things";

/** The four groups the app shows. Every record is in exactly one. */
export const GROUPS: readonly { id: GroupId; title: string; about: string; add: string }[] = [
  {
    id: "self",
    title: "My sign names",
    about: "Your own sign names. You can have more than one: at home, at school, at work, with old friends.",
    add: "Add a sign name of mine",
  },
  {
    id: "people",
    title: "People",
    about: "How you sign other people's names. These stay private unless the person agreed, or is a public figure.",
    add: "Add a person",
  },
  {
    id: "places",
    title: "Places",
    about: "Towns, schools, buildings, countries: the signs you use for them.",
    add: "Add a place",
  },
  {
    id: "things",
    title: "Organizations, products and words",
    about: "Stores, clubs, apps, brands, and everyday words you sign your own way.",
    add: "Add an organization, product or word",
  },
];

export function groupOf(r: Pick<SignRecord, "kind" | "self">): GroupId {
  if (r.kind === "person") return r.self ? "self" : "people";
  if (r.kind === "place") return "places";
  return "things";
}

export const kindFor = (g: GroupId): Kind => (g === "self" || g === "people" ? "person" : g === "places" ? "place" : "organization");

export type StartOptions = {
  ownerName?: string;
  language?: string;
  writtenLanguage?: string;
  regions?: string[];
  /** §3.6: a profile for a child names a guardian. */
  minor?: { guardian: string };
};

/** A new, empty personal profile. */
export function newProfile(o: StartOptions = {}): Profile {
  const name = o.ownerName?.trim();
  const p: Profile = {
    standard: STANDARD,
    version: "0.3",
    profile: "personal",
    // §1 table: a 0.3 personal profile leaves the name out when it is not known. A writer never makes one up.
    owner: { ...(name ? { name } : {}), ...(o.minor ? { minor: true } : {}) },
    ...(o.minor ? { steward: { name: o.minor.guardian.trim(), role: "guardian" as const } } : {}),
    language: o.language?.trim() || "ase",
    ...(o.writtenLanguage?.trim() ? { writtenLanguage: o.writtenLanguage.trim() } : {}),
    ...(o.regions?.length ? { regions: o.regions } : {}),
    updated: today(),
    training: false,
    terms: TERMS,
    names: [],
  };
  p.version = versionFor(p);
  return p;
}

/** Parse "US, US-MD" into region codes, or say which one is not a code. */
export function parseRegions(text: string): { ok: true; regions: string[] } | { ok: false; bad: string } {
  const regions = text
    .split(/[\s,]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const bad = regions.find((r) => !/^[A-Z]{2}(-[A-Z0-9]{1,3})?$/.test(r));
  return bad ? { ok: false, bad } : { ok: true, regions: [...new Set(regions)] };
}

/** A record id from a name: letters, digits, dots, hyphens; different from every id taken. */
export function newId(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "name";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** A blank record for a group. Every record starts private: the owner widens it (§4). */
export function blankRecord(g: GroupId): SignRecord {
  return { id: "", name: "", kind: kindFor(g), ...(g === "self" ? { self: true } : {}), form: "spelled", share: "private" };
}

/** A share level the owner may pick for this record, or why not. */
export type ShareChoice = { share: Share; allowed: boolean; why?: string };

/**
 * Which share levels this record may have. These follow the standard, except
 * the last, which is this app's own choice and says so.
 */
export function shareChoices(r: SignRecord, p: Pick<Profile, "owner">): ShareChoice[] {
  return (["private", "family", "community", "public"] as const).map((share) => {
    if (share === "private") return { share, allowed: true };
    // §6.9: a retired record is private.
    if (r.status === "retired") return { share, allowed: false, why: "A retired sign name stays private." };
    if (share !== "public") return { share, allowed: true };
    // §3.6: a child's records are never public.
    if (p.owner.minor) return { share, allowed: false, why: "A child's profile is never public." };
    // §3.2: another person's sign name is not public unless they agreed, are a public figure, or have died (with sources).
    if (r.kind === "person" && !r.self && !r.subjectConsent && !r.publicFigure && !r.historical)
      return { share, allowed: false, why: "Only if they agreed, or they are a public figure." };
    // §2 table, §15.13: a name one circle uses is never public.
    if (r.circleOnly) return { share, allowed: false, why: "A name only one circle uses is never public." };
    // Rule 6 says a home sign goes only to the people the owner picks. This app does not offer public for one.
    if (r.origin === "homesign" || r.origin === "family")
      return { share, allowed: false, why: "Home and family signs go only to the people you pick." };
    return { share, allowed: true };
  });
}

/**
 * Bring a draft record into line with the rules it would otherwise break,
 * where the fix is certain. Returns the record to keep.
 */
export function tidy(r: SignRecord): SignRecord {
  const out: SignRecord = { ...r };
  const drop = (k: keyof SignRecord) => delete (out as Record<string, unknown>)[k];
  // Empty text is left out, never written as "" (the schema wants at least one character).
  for (const [k, v] of Object.entries(out)) if (v === "" || (Array.isArray(v) && v.length === 0)) drop(k as keyof SignRecord);
  // §2 table: letters are for initialized and lexicalized signs.
  if (out.form !== "initialized" && out.form !== "lexicalized") drop("letters");
  // §2.1: a spelled name needs no description; the owner may still keep one.
  if (out.status === "retired") {
    // §6.9: retired is private, never preferred, never a default, never training.
    out.share = "private";
    drop("preferred");
    drop("defaultFor");
    drop("training");
  } else {
    drop("retiredOn");
    drop("replacedBy");
    drop("status");
  }
  // §2 table: selfUse is only on the owner's own records, and a name never used to introduce oneself is not preferred.
  if (!out.self) drop("selfUse");
  if (out.selfUse === true) drop("selfUse"); // true is the default
  if (out.selfUse === false) drop("preferred");
  // §15.13: a circle-only name has a circle, is not public, and is never used in or the default for public.
  if (!out.circleOnly) drop("circleOnly");
  if (out.circleOnly) {
    if (out.contexts) out.contexts = out.contexts.filter((c) => c !== "public");
    if (out.defaultFor) out.defaultFor = out.defaultFor.filter((c) => c !== "public");
    if (out.contexts?.length === 0) drop("contexts");
    if (out.defaultFor?.length === 0) drop("defaultFor");
  }
  // §15.6 and the schema: a past record (with until) is not a default.
  if (out.until) drop("defaultFor");
  if (!out.subjectConsent) drop("subjectConsent");
  if (!out.publicFigure) drop("publicFigure");
  if (!out.preferred) drop("preferred");
  if (out.self) {
    drop("subjectConsent");
    drop("publicFigure");
  }
  return out;
}

/** What a draft record still needs, in plain words. Empty when it can be kept. */
export function recordProblems(r: SignRecord, p: Profile): string[] {
  const out: string[] = [];
  if (!r.name.trim()) out.push("Write the name.");
  // §2.1: every sign that is not spelled has a description, a motion, or both. This app does not write motion files.
  if (r.form !== "spelled" && !r.description?.trim())
    out.push("Describe the sign in your own words: its handshape, where it is made, how it moves.");
  if ((r.form === "initialized" || r.form === "lexicalized") && !r.letters?.trim())
    out.push(r.form === "initialized" ? "Write the letter or letters the sign is built on." : "Write the letters of the spelling.");
  if (r.letters && !/^[\p{L}]{1,8}$/u.test(r.letters.trim())) out.push("Letters are one to eight letters, with no spaces.");
  if (r.circleOnly && !r.circle?.trim()) out.push("Say who uses this name: the circle.");
  const allowed = shareChoices(r, p).find((c) => c.share === r.share);
  if (allowed && !allowed.allowed) out.push(allowed.why!);
  return out;
}

/** The profile with this record put in (added, or in place of the one with its id). */
export function putRecord(p: Profile, r: SignRecord, originalId?: string): Profile {
  const rec = tidy(r);
  if (!rec.id) rec.id = newId(rec.name, new Set(p.names.map((x) => x.id)));
  const at = p.names.findIndex((x) => x.id === (originalId ?? rec.id));
  const names = [...p.names];
  if (at >= 0) names[at] = rec;
  else names.push(rec);
  return stamp({ ...p, names });
}

export const removeRecord = (p: Profile, id: string): Profile => stamp({ ...p, names: p.names.filter((r) => r.id !== id) });

/**
 * §15.8: when a name changes, the old record is kept (retired or with until) and a new one added.
 * Retire `id`, optionally naming the record used now.
 */
export function retire(p: Profile, id: string, replacedBy?: string, on = today()): Profile {
  const r = p.names.find((x) => x.id === id);
  if (!r) return p;
  return putRecord(p, { ...r, status: "retired", retiredOn: on, ...(replacedBy ? { replacedBy } : {}) });
}

/** Set `updated` and the lowest version that fits (§12.2). */
export function stamp(p: Profile, on = today()): Profile {
  const out = { ...p, updated: on };
  out.version = versionFor(out);
  return out;
}

/** Check the whole profile with core before it is kept or saved. */
export function check(p: Profile): Note[] {
  const v = validate(p);
  return v.ok ? [] : v.problems;
}

export type Incoming = {
  /** Records that are new to this profile. */
  fresh: SignRecord[];
  /** Records whose id is already here with something different. Each needs a yes before it replaces. */
  clashes: { incoming: SignRecord; existing: SignRecord }[];
  /** Records already here exactly as they are. */
  same: number;
};

/** Open a file: read it with core (§13), and sort its records against the profile. Never overwrites. */
export function openFile(
  p: Profile | null,
  bytes: Uint8Array,
): { ok: true; file: Profile; incoming: Incoming; expired: boolean } | { ok: false; problems: Note[] } {
  const r = readProfile(bytes);
  if (!r.ok) return r;
  if (r.profile.profile !== "personal")
    return {
      ok: false,
      problems: [
        {
          rule: "§3.1",
          path: "profile",
          message:
            r.profile.profile === "regional"
              ? "This is a regional list: the signs a community uses. It is not your own profile."
              : "This is an entry from a public register. It is not your own profile.",
        },
      ],
    };
  const have = new Map((p?.names ?? []).map((x) => [x.id, x]));
  const incoming: Incoming = { fresh: [], clashes: [], same: 0 };
  for (const rec of r.profile.names) {
    const ex = have.get(rec.id);
    if (!ex) incoming.fresh.push(rec);
    else if (JSON.stringify(ex) === JSON.stringify(rec)) incoming.same++;
    else incoming.clashes.push({ incoming: rec, existing: ex });
  }
  return { ok: true, file: r.profile, incoming, expired: r.expired };
}

/** Bring in what was chosen. A clash replaces only when its id is in `replace` (the owner said yes). */
export function bringIn(p: Profile, chosen: readonly SignRecord[], replace: ReadonlySet<string>): Profile {
  let out = p;
  const ids = new Set(p.names.map((x) => x.id));
  for (const r of chosen) {
    if (ids.has(r.id) && !replace.has(r.id)) continue;
    out = { ...out, names: ids.has(r.id) ? out.names.map((x) => (x.id === r.id ? r : x)) : [...out.names, r] };
    ids.add(r.id);
  }
  return stamp(out);
}

/** The circles named in the profile, for the "who is watching" choice. */
export const circlesIn = (p: Profile): string[] => [...new Set(p.names.map((r) => r.circle).filter((c): c is string => !!c))];

export const SETTING_ORDER: readonly Context[] = ["home", "family", "school", "friends", "work", "community", "public"];
