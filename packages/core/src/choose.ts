// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// A reference implementation of §6 "Choosing the sign", with the rules of
// §15 "Several sign names" that decide which of a person's names fits.
// Every branch cites its section. Where the standard is silent, the code takes
// the most conservative path (spell, or ask) and says so with `// OPEN:`.
//
// Pure: no storage, no network, no clock unless `today` is left out.
// Profiles passed in must already be good files (validate.ts, §13.2).

import { CONTEXTS, VERSIONS, type Context, type Profile, type Share, type SignRecord } from "./types.js";
import { today as localToday } from "./validate.js";

/** A group the owner placed a viewer in (§4 table). Anyone else is a member of the public (§4.3). */
export type ViewerGroup = "family" | "community";

/** How a profile came to the app (§3.4). */
export type Trust = "in-hand" | "at-address" | "unverified";

export type Held = {
  profile: Profile;
  /** §3.4. Defaults to "in-hand". */
  trust?: Trust;
  /** The date a copy fetched from an address was fetched, YYYY-MM-DD (§4.5). Leave out for a file in hand. */
  fetched?: string;
};

/** Where records come from, in the order §6.2 takes them. */
export type Sources = {
  /** §6.2.1: the named person's own profile. */
  person?: Held;
  /** §6.2.2: the profile of the user the signer signs for. */
  user?: Held;
  /** §6.2.4: the regional lists the user picked, in the order they picked them. */
  lists?: Held[];
  /** §6.2.3 and §6.2.5: entries from the registers the user picked, in the order they picked them. */
  registers?: Held[];
};

export type ChooseRequest = {
  /** The written name to sign. May be left out for an introduction. */
  name?: string;
  /** The sign language in use, ISO 639-3. Defaults to the user's profile, then the person's. */
  language?: string;
  /** The groups the viewer belongs to. Left out: a member of the public (§4.3, §15.10). */
  viewer?: ViewerGroup | readonly ViewerGroup[];
  /** The setting, from the owner (§15.5). Left out: not known (§15.10). */
  setting?: Context;
  /** The circle the owner placed this audience in, in the owner's words (§15.13). */
  circle?: string;
  /** The audience is mixed, or the app is not sure who is there (§15.13, §15.15). */
  mixed?: boolean;
  /** The people here know more than one person who could carry this name (§15.15). */
  ambiguous?: boolean;
  /** The user introduces themself (§15.16, §15.17). The user's profile is then the person's own. */
  introduction?: boolean;
  /** The viewer has seen this person's sign name from this signer before (§6.7). Default false. */
  viewerKnowsSign?: boolean;
  /** YYYY-MM-DD, for `expires` and the 30 day limit (§4.5). */
  today?: string;
};

export type SourceKind = "person" | "user" | "register-self" | "list" | "register";

export type SourceInfo = {
  kind: SourceKind;
  /** Position in `lists` or `registers`. */
  index?: number;
  /** Who keeps it: §7.2 and §16 (apps) rule 1 say an app shows this. */
  owner?: string;
  /** The profile's address, if it has one. */
  id?: string;
  /** §16 (operator) rule 2: an app shows the verification level with an entry. */
  verification?: string;
};

export type Candidate = { record: SignRecord; source: SourceInfo };

/** One step of the decision, with the rule that made it. */
export type Step = { rule: string; text: string };

export type Choice =
  | {
      action: "sign";
      record: SignRecord;
      source: SourceInfo;
      /** §6.7, §15.10, §15.17: fingerspell `letters` first, then give the sign. */
      spellFirst: boolean;
      /** What to fingerspell (§6.4): the record's `spelling`, or its written name. */
      letters: string;
      /** §7.5: the other signs a list or register holds for the name, for the user to see and switch to. Never a person's other names (§15.12). */
      others: Candidate[];
      trace: Step[];
    }
  | {
      action: "spell";
      /** §6.4: `spelling` if a record has one, the written name if not. */
      letters: string;
      reason: string;
      /** Present when a record said to spell (form `spelled`). */
      record?: SignRecord;
      source?: SourceInfo;
      trace: Step[];
    }
  | {
      action: "ask";
      /** The records that tie. May be empty when the question is which person is meant (§15.15). */
      candidates: Candidate[];
      reason: string;
      trace: Step[];
    };

// ---------------------------------------------------------------- helpers

/** §12.8: Unicode NFC, then capital and small letters alike. Never "similar". */
// OPEN: §12.8 says "ignore the difference between capital and small letters" but does not name a
// case mapping. JavaScript has no full case folding, so this uses toLowerCase() after NFC. Names
// that differ only under full folding (such as "ß" and "ss") do not match. That is the safer side.
export const nameKey = (s: string): string => s.normalize("NFC").toLowerCase();

const namesOf = (r: SignRecord): string[] => [r.name, ...(r.aliases ?? [])];
const nameMatches = (r: SignRecord, name: string): boolean =>
  namesOf(r).some((n) => nameKey(n) === nameKey(name));
const langOf = (p: Profile, r: SignRecord): string => r.language ?? p.language;
// §6.4: `spelling` if the record has one, the written name if not.
// OPEN: when the request matched an alias (Toby, for a record named Tobias), §6.4 still says
// "the written name", which this code reads as the record's `name`. The page's example says old
// friends use "a quick spelled T-O-B-Y"; the standard has no field that ties a spelling to an alias.
const lettersOf = (r: SignRecord): string => r.spelling ?? r.name;

const days = (a: string, b: string): number => {
  const t = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1);
  };
  return Math.round((t(b) - t(a)) / 86_400_000);
};

type Audience = {
  levels: ReadonlySet<Share>;
  setting: Context;
  /** §15.10: the setting or the viewer is not known, or §15.13: the audience is mixed. */
  unknown: boolean;
  circle: string | undefined;
};

function audienceOf(req: ChooseRequest): Audience {
  const groups = req.viewer === undefined ? [] : typeof req.viewer === "string" ? [req.viewer] : [...req.viewer];
  // §15.10: when the setting or the viewer is not known, the setting is public and the viewer a member of the public.
  // §15.13: where the audience is mixed, the signer uses the record it would use for the public.
  // §15.15: an app that is not sure SHOULD treat the audience as mixed.
  const unknown = req.mixed === true || req.setting === undefined || groups.length === 0;
  // §4.3: a viewer the app cannot place is a member of the public. `private` is never signed to a viewer (§4 table).
  const levels = new Set<Share>(["public"]);
  if (!unknown) for (const g of groups) levels.add(g);
  return {
    levels,
    setting: unknown ? "public" : (req.setting as Context),
    unknown,
    circle: unknown ? undefined : req.circle?.normalize("NFC"),
  };
}

type Filter = { ok: true } | { ok: false; rule: string; why: string };

/**
 * §6.1: does this record fit the language, its status, its dates, the viewer and the setting?
 * The name is checked by the caller. `mode` says whether the owner is introducing themself.
 */
function fits(p: Profile, r: SignRecord, language: string, aud: Audience, introduction: boolean): Filter {
  // §6.5: never a record from one sign language while signing another.
  if (langOf(p, r) !== language)
    return { ok: false, rule: "§6.5", why: `it is in another sign language (${langOf(p, r)})` };
  // §6.9: retired means retired. A signer never signs it or offers it.
  if (r.status === "retired") return { ok: false, rule: "§6.9", why: "it is retired" };
  // §6.1, §15.7: a record with `until` is past, history and never the name in use.
  if (r.until !== undefined) return { ok: false, rule: "§15.7", why: `it is past (used until ${r.until})` };
  // §4.3, §6.1: the share level must cover this viewer. §6.8: a family sign or a homesign goes no further.
  if (!aud.levels.has(r.share)) {
    const homely = r.share === "family" || r.origin === "family" || r.origin === "homesign";
    return {
      ok: false,
      rule: homely ? "§6.8" : "§4.3",
      why:
        r.share === "private"
          ? "it is private: no app signs it to a viewer"
          : `it is shared with ${r.share} only, and this viewer is not placed there`,
    };
  }
  // §15.3: a record with contexts is used only in those settings. `public` in contexts fits every setting (§15 table).
  if (r.contexts && !r.contexts.includes(aud.setting) && !r.contexts.includes("public"))
    return { ok: false, rule: "§15.3", why: `it is used only in ${r.contexts.join(", ")}` };
  // §15.13: a name one circle uses is used only where that circle is the audience.
  if (r.circleOnly === true) {
    // OPEN: the standard does not say how an app compares the audience's circle with `circle`
    // (they are the owner's own words). This compares them exactly, after NFC.
    if (aud.unknown || aud.circle === undefined || aud.circle !== r.circle?.normalize("NFC"))
      return { ok: false, rule: "§15.13", why: "it is used only within one circle, and this audience is not that circle" };
  }
  // §15.16: a name the owner never introduces themself with.
  if (r.selfUse === false) {
    if (introduction)
      return { ok: false, rule: "§15.16", why: "the owner never introduces themself with it" };
    // OPEN: §15.16 says such a name "is used only when others in its circle name the owner", but
    // a record may set selfUse false without circleOnly. This code then asks for the same circle
    // as §15.13 does, the more careful reading.
    if (aud.unknown || aud.circle === undefined || aud.circle !== r.circle?.normalize("NFC"))
      return { ok: false, rule: "§15.16", why: "others use it only within its circle, and this audience is not that circle" };
  }
  return { ok: true };
}

type Pick = { record: SignRecord } | { tie: SignRecord[] };

/**
 * §6.3 and §15.9: when one place has several. defaultFor names the setting, then preferred,
 * then the region first in the user's regions, then (a person's own names only) file order.
 * §6.3: it MUST NOT choose by how common a sign is. Nothing here counts anything.
 */
function tieBreak(cands: SignRecord[], aud: Audience, regions: readonly string[], own: boolean, trace: Step[]): Pick {
  if (cands.length === 1) return { record: cands[0]! };
  let left = cands;
  // §6.3, §15.9, §15.10: the one whose defaultFor names the setting.
  const d = left.filter((r) => r.defaultFor?.includes(aud.setting));
  if (d.length === 1) {
    trace.push({ rule: own ? "§15.9" : "§6.3", text: `"${d[0]!.id}" is the default for ${aud.setting}.` });
    return { record: d[0]! };
  }
  // OPEN: §15.6 says at most one record SHOULD be the default for a setting, but does not say what
  // a signer does when two are. This code keeps only those and goes on to the next step.
  if (d.length > 1) left = d;
  // §6.3, §15.9: the one marked preferred.
  const p = left.filter((r) => r.preferred === true);
  if (p.length === 1) {
    trace.push({ rule: own ? "§15.9" : "§6.3", text: `"${p[0]!.id}" is marked preferred.` });
    return { record: p[0]! };
  }
  if (p.length > 1) left = p;
  // §6.3: the one whose region comes first in the user's regions.
  for (const reg of regions) {
    const r = left.filter((x) => x.region === reg);
    if (r.length === 1) {
      trace.push({ rule: "§6.3", text: `"${r[0]!.id}" is for ${reg}, first in the user's regions.` });
      return { record: r[0]! };
    }
    if (r.length > 1) {
      left = r;
      break;
    }
  }
  // §6.3, §15.9: a person's own sign names: the first in the file. The order of the file is the owner's order.
  if (own) {
    trace.push({ rule: own ? "§15.9" : "§6.3", text: `"${left[0]!.id}" is first in the owner's file.` });
    return { record: left[0]! };
  }
  // §6.3: for any other name it asks the user or it fingerspells.
  return { tie: left };
}

// ---------------------------------------------------------------- choose

/** One of the places of §6.2. Lists (and registers) the user picked together form one place. */
type Place = { kind: SourceKind; members: { held: Held; index?: number }[]; own: boolean };

/**
 * Choose how to sign a written name to one viewer, in one sign language (§6).
 *
 * Returns `sign` (with whether to fingerspell first), `spell`, or `ask`.
 * `trace` lists each step and the rule behind it.
 */
export function choose(request: ChooseRequest, sources: Sources): Choice {
  const trace: Step[] = [];
  const now = request.today ?? localToday();
  const aud = audienceOf(request);
  const intro = request.introduction === true;
  const person = intro ? (sources.user ?? sources.person) : sources.person;
  // The sign language in use: given, or the user's, or the first profile's that there is.
  const language =
    request.language ??
    sources.user?.profile.language ??
    person?.profile.language ??
    sources.lists?.[0]?.profile.language ??
    sources.registers?.[0]?.profile.language;
  const name = request.name?.trim() ? request.name.trim() : undefined;
  const regions = sources.user?.profile.regions ?? [];

  if (aud.unknown)
    trace.push({
      rule: request.mixed ? "§15.13" : "§15.10",
      text: request.mixed
        ? "The audience is mixed, so the signer uses what it would use for the public."
        : "The setting or the viewer is not known, so the setting is public and the viewer is a member of the public.",
    });

  // The spell fallback. §6.1 rule 1 of the ten rules: a name with no record is fingerspelled from its written form.
  const spell = (reason: string, rule: string, letters?: string): Choice => {
    // §15.15: where a name could mean more than one person, it is used for none of them, spelled or signed.
    if (request.ambiguous && letters === undefined)
      return {
        action: "ask",
        candidates: [],
        reason: "This name could mean more than one person here, so it is used for none of them. Ask the user who is meant.",
        trace: [...trace, { rule: "§15.15", text: "The name could mean more than one person here." }],
      };
    const l = letters ?? name ?? person?.profile.owner.name;
    if (l === undefined)
      return { action: "ask", candidates: [], reason: "There is no written name to spell.", trace };
    trace.push({ rule, text: reason });
    return { action: "spell", letters: l, reason, trace };
  };

  if (language === undefined) return spell("No sign language was given, so nothing can be signed.", "§6.5");
  if (!name && !intro) return { action: "ask", candidates: [], reason: "There is no written name to sign.", trace };

  // Is a held profile usable at all?
  const usable = (h: Held, label: string, want: Profile["profile"]): boolean => {
    const p = h.profile;
    // §12.4: a version it does not know: use nothing from it.
    if (!(VERSIONS as readonly string[]).includes(p.version)) {
      trace.push({ rule: "§12.4", text: `${label} says version ${p.version}, which this code does not know. Nothing in it is used.` });
      return false;
    }
    if (p.profile !== want) {
      trace.push({ rule: "§6.2", text: `${label} is a ${p.profile} profile, not a ${want} one. It is not used here.` });
      return false;
    }
    // §4.5: no copy is used after its expires date.
    if (p.expires !== undefined && p.expires < now) {
      trace.push({ rule: "§4.5", text: `${label} expired on ${p.expires}. Nothing in it is used.` });
      return false;
    }
    // §4.5: a fetched copy more than 30 days old is not used.
    if (h.fetched !== undefined && days(h.fetched, now) > 30) {
      trace.push({ rule: "§4.5", text: `${label} was fetched more than 30 days ago. It is not used.` });
      return false;
    }
    return true;
  };

  // §6.2: the places, in order.
  const places: Place[] = [];
  if (person) {
    // §3.4: an unverified copy is never used to sign a person's sign name to other people.
    if ((person.trust ?? "in-hand") === "unverified")
      trace.push({ rule: "§3.4", text: "The person's profile is unverified: not in hand and not at their address. It is not used." });
    else if (usable(person, "The person's own profile", "personal")) places.push({ kind: "person", members: [{ held: person }], own: true });
  }
  if (sources.user && !intro && usable(sources.user, "The user's profile", "personal"))
    places.push({ kind: "user", members: [{ held: sources.user }], own: false });
  const entries = (sources.registers ?? []).map((h, index) => ({ h, index }));
  const isSelfEntry = (h: Held) =>
    h.profile.listing?.verification === "self" && (h.profile.subject as { kind?: unknown } | undefined)?.kind === "person";
  const okEntries = intro ? [] : entries.filter(({ h, index }) => usable(h, `Register entry ${index + 1}`, "entry"));
  const group = (kind: SourceKind, own: boolean, members: { held: Held; index: number }[]) => {
    if (members.length) places.push({ kind, members, own });
  };
  // §6.2.3: for a person's name, that person's own entry in a register the user picked, with verification self.
  group("register-self", true, okEntries.filter(({ h }) => isSelfEntry(h)).map(({ h, index }) => ({ held: h, index })));
  // §6.2.4: the regional lists the user picked, in the order they picked them.
  // OPEN: §6.2.4 takes "the regional lists that user picked, in the order they picked them" as one
  // place, and §7.5 speaks of the lists holding "more than one sign for a name". This code reads the
  // picked lists as one place: their records are pooled in the user's order and §6.3 chooses among
  // them. The order of the lists is not itself used to break a tie (the standard does not say it is);
  // it only orders the candidates and the `others` shown to the user.
  if (!intro)
    group(
      "list",
      false,
      (sources.lists ?? [])
        .map((h, index) => ({ held: h, index }))
        .filter(({ held, index }) => usable(held, `Regional list ${index + 1}`, "regional")),
    );
  // §6.2.5: other entries in the registers the user picked, in the order they picked them. Read as one place, as above.
  group("register", false, okEntries.filter(({ h }) => !isSelfEntry(h)).map(({ h, index }) => ({ held: h, index })));

  const infoOf = (kind: SourceKind, m: { held: Held; index?: number }): SourceInfo => ({
    kind,
    ...(m.index !== undefined ? { index: m.index } : {}),
    ...(m.held.profile.owner.name ? { owner: m.held.profile.owner.name } : {}),
    ...(m.held.profile.id ? { id: m.held.profile.id } : {}),
    ...(m.held.profile.listing?.verification ? { verification: m.held.profile.listing.verification } : {}),
  });
  /** Which member of a place each record came from. */
  const origin = new Map<SignRecord, SourceInfo>();

  /** The result once a place has its record. */
  const finish = (pl: Place, cands: SignRecord[], record: SignRecord): Choice => {
    const source = origin.get(record)!;
    // §6.4: to fingerspell, `spelling` if the record has one, the written name if not.
    if (record.form === "spelled") {
      trace.push({ rule: "§6.4", text: `"${record.id}" says this name is spelled.` });
      return { action: "spell", letters: lettersOf(record), reason: "The record says this name is spelled.", record, source, trace };
    }
    // §6.7: the first time a person's sign name is signed to a viewer who may not know it, spell first.
    // §15.10: with an unknown audience it spells first. §15.17: an introduction spells first.
    const isPerson = record.kind === "person";
    const spellFirst = isPerson && (intro || aud.unknown || request.viewerKnowsSign !== true);
    if (spellFirst)
      trace.push({
        rule: intro ? "§15.17" : aud.unknown ? "§15.10" : "§6.7",
        text: `Spell ${lettersOf(record)} first, then give the sign name.`,
      });
    // §7.5: let the user see the other signs a list holds and switch. §16 (accounts) rule 6: show disputed accounts side by side.
    // §15.12: never a list of a person's other names, except to the owner.
    const others =
      pl.kind === "list" || pl.kind === "register"
        ? cands.filter((r) => r !== record).map((r) => ({ record: r, source: origin.get(r)! }))
        : [];
    return { action: "sign", record, source, spellFirst, letters: lettersOf(record), others, trace };
  };

  for (const pl of places) {
    const label =
      pl.kind === "person" ? (intro ? "the owner's own profile" : "the person's own profile")
      : pl.kind === "user" ? "the user's profile"
      : pl.kind === "list" ? "the regional lists the user picked"
      : pl.kind === "register-self" ? "the person's own register entry"
      : "the other register entries";
    // §3.1: a person's own sign names are the records with self true, and only in their own profile or self entry.
    const own = pl.kind === "person" || pl.kind === "register-self";
    const pool: SignRecord[] = [];
    const profileOf = new Map<SignRecord, Profile>();
    for (const m of pl.members)
      for (const r of m.held.profile.names)
        if (!own || r.self === true) {
          pool.push(r);
          profileOf.set(r, m.held.profile);
          origin.set(r, infoOf(pl.kind, m));
        }

    // An introduction chooses among all of the owner's own names for the setting (§15.17); otherwise by written name (§6.1).
    const named = intro ? pool : pool.filter((r) => nameMatches(r, name!));
    const usableHere: SignRecord[] = [];
    for (const r of named) {
      const p = profileOf.get(r)!;
      // §15.15: a name that could mean more than one person is used for none of them.
      if (request.ambiguous && !intro) {
        trace.push({ rule: "§15.15", text: `In ${label}, "${r.id}" is left out: this name could mean more than one person here.` });
        continue;
      }
      const f = fits(p, r, language, aud, intro);
      if (f.ok) usableHere.push(r);
      else trace.push({ rule: f.rule, text: `In ${label}, "${r.id}" is left out: ${f.why}.` });
    }

    if (usableHere.length > 0) {
      trace.push({ rule: "§6.2", text: `${usableHere.length} record${usableHere.length > 1 ? "s" : ""} fit in ${label}. The signer stops here.` });
      // §6.3: "the records are a person's own sign names": the person's own profile or self entry, or the user's own self records.
      const ownNames = pl.own || (pl.kind === "user" && usableHere.every((r) => r.self === true));
      const pick = tieBreak(usableHere, aud, regions, ownNames, trace);
      if ("record" in pick) return finish(pl, usableHere, pick.record);
      // §6.3: for any other name it asks the user or it fingerspells.
      trace.push({ rule: "§6.3", text: "Nothing settles which one. The signer asks the user, or spells." });
      return {
        action: "ask",
        candidates: pick.tie.map((record) => ({ record, source: origin.get(record)! })),
        reason: "More than one sign fits and nothing in the standard settles which. Ask the user, or spell.",
        trace,
      };
    }

    // The named person's own profile has this name, but no record of it fits here.
    if (pl.own && pl.kind === "person" && (named.length > 0 || request.ambiguous)) {
      // §15.13, §15.15: where the audience is mixed or the name could mean more than one person, the signer
      // falls back to the person's own name for that setting, and to the public one if it has no other.
      if (!intro && (aud.unknown || request.ambiguous || named.some((r) => r.circleOnly || r.selfUse === false))) {
        const p = pl.members[0]!.held.profile;
        const rest = pool.filter((r) => !named.includes(r) && fits(p, r, language, aud, false).ok);
        if (rest.length > 0) {
          trace.push({ rule: request.ambiguous ? "§15.15" : "§15.13", text: `The signer falls back to the person's own name for this setting.` });
          const pick = tieBreak(rest, aud, regions, true, trace);
          if ("record" in pick) return finish(pl, rest, pick.record);
        }
      }
      // §3.3: the person's own record comes first, and a register entry never brings a name into a
      // circle the owner kept it out of (§16, apps, rule 5).
      // OPEN: §6.2 says to stop at the first place "that has one". When the person's own profile has
      // the name but none of its records fit this viewer, the standard does not say whether a lower
      // place (the user's own note, a list, a register) may fill in. This code does not let it, and spells.
      trace.push({
        rule: "§3.3",
        text: `${label[0]!.toUpperCase()}${label.slice(1)} has this name, but none of its records fit here. No other source is used for this person.`,
      });
      return spell("The person's own record cannot be used here, so the name is spelled.", "§3.3");
    }

    // The owner introducing themself, with no record that fits.
    if (intro) {
      // §15.17: in a sign language the owner has no record for, spell and give no sign name.
      // §15.10: if no record fits, it spells and stops there.
      return spell("No sign name of the owner's fits this setting and viewer, so the name is spelled.", "§15.10");
    }
  }

  // §6.2.6: nothing: it fingerspells. Rule 1: an app never makes up a sign for a name.
  return spell("No record fits, so the name is spelled. An app never makes up a sign.", "§6.2");
}

/** The settings, in the standard's order (§15). */
export const SETTINGS: readonly Context[] = CONTEXTS;
