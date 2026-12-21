// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// Is this a good file? §1 (the file), §12 (versions), §13 (bad files).
// The rules the schema can check are checked against the published schema
// itself (schemaCheck.ts). The rules it cannot check are here, each with its
// section. A bad file is refused whole: no part of it is used (§13.4).

import { isObj, utf8Decode, utf8Encode } from "./bytes.js";
import { check, type Problem, type Schema } from "./schemaCheck.js";
import { REGISTER_SCHEMA, SCHEMA, SCHEMA_02 } from "./schemas.js";
import {
  LIMITS,
  STANDARD,
  VERSIONS,
  type Profile,
  type SignRecord,
  type Version,
} from "./types.js";

/** One problem or warning, in plain words, with the rule it comes from. */
export type Note = {
  /** The section and rule, such as "§13.2", or "schema" for a schema rule. */
  rule: string;
  /** Where in the file, such as "names[2].share". Empty for the whole file. */
  path: string;
  message: string;
};

export type Validation =
  | {
      ok: true;
      profile: Profile;
      version: Version;
      /** §4.5: a file past its `expires` date is still a good file, but no app signs or recognizes from it. */
      expired: boolean;
      /** SHOULD-level advice. A file with warnings is still a good file. */
      warnings: Note[];
    }
  | { ok: false; problems: Note[] };

export type ValidateOptions = {
  /** Today's date as YYYY-MM-DD, for `expires`. Defaults to the local date. */
  today?: string;
};

/** Today as YYYY-MM-DD in local time. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const isVersion = (v: unknown): v is Version => (VERSIONS as readonly unknown[]).includes(v);

/** The schema a file is checked against: 0.2 against schema-0.2.json, 0.3 and 0.4 against schema.json (§1.2). */
export const schemaFor = (version: Version): Schema => (version === "0.2" ? SCHEMA_02 : SCHEMA);

const pathText = (p: (string | number)[]): string =>
  p.reduce<string>(
    (s, k) => (typeof k === "number" ? `${s}[${k}]` : s ? `${s}.${k}` : k),
    "",
  );

/** A schema problem in plain words, naming the record by number and name. */
function plain(p: Problem, json: unknown): Note {
  const [first, second] = p.path;
  let where = "The file";
  if (first === "names" && typeof second === "number" && isObj(json) && Array.isArray(json.names)) {
    const r = json.names[second];
    const name = isObj(r) && typeof r.name === "string" ? ` (${r.name.slice(0, 40)})` : "";
    where = `Record ${second + 1}${name}`;
  } else if (first === "owner") where = "The owner";
  const field = p.path.length > (first === "names" ? 2 : 0) ? `, ${pathText(p.path)},` : "";
  const message =
    p.keyword === "allOf" ? `${where}: ${p.message}` : `${where}${field} ${p.message}.`;
  return { rule: "schema", path: pathText(p.path), message };
}

/**
 * The first key that appears twice in one object, or null. Most JSON parsers
 * keep the last value and say nothing (§13.3), so this runs before parsing is
 * trusted. It assumes the text already parsed as JSON.
 */
export function duplicateKey(text: string): string | null {
  const stack: (Set<string> | null)[] = [];
  let expectKey = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      const top = stack[stack.length - 1];
      if (expectKey && top) {
        let key: string;
        try {
          key = JSON.parse(text.slice(i, j + 1)) as string;
        } catch {
          return null;
        }
        if (top.has(key)) return key;
        top.add(key);
        expectKey = false;
      }
      i = j;
    } else if (c === "{") {
      stack.push(new Set());
      expectKey = true;
    } else if (c === "[") {
      stack.push(null);
      expectKey = false;
    } else if (c === "}" || c === "]") {
      stack.pop();
      expectKey = false;
    } else if (c === ",") expectKey = !!stack[stack.length - 1];
  }
  return null;
}

const fail = (rule: string, message: string, path = ""): Validation => ({
  ok: false,
  problems: [{ rule, path, message }],
});

/**
 * Check a parsed profile. Every rule the schema can check, against the schema
 * for the file's version, and the rules it cannot:
 * the standard's address (§1), known versions only (§12.1, §12.4), ids
 * different from each other (§2), and the `expires` date (§4.5).
 */
export function validate(json: unknown, opts: ValidateOptions = {}): Validation {
  // §1.1: the top level is an object.
  if (!isObj(json)) return fail("§1.1", "This is not a sign names profile. Its top level is not an object.");
  // §1 table: `standard` is this page's address, so an app knows what it is reading.
  if (json.standard !== STANDARD)
    return fail("§1", "This is not a sign names profile. It does not name the standard.", "standard");
  // The other files of a public register are not profiles (§16, the files).
  if (typeof json.file === "string" && json.profile === undefined)
    return fail(
      "§16",
      `This is the ${json.file} file of a public register, not a profile. Check it with validateRegisterFile.`,
      "file",
    );
  // §2.4: a 0.1 file is not a valid 0.2 file. §12.1: read only the versions this code was built for.
  if (json.version === "0.1")
    return fail(
      "§2.4",
      "This file follows draft 0.1. A 0.1 file is not a valid 0.2 file. It has to be brought forward first.",
      "version",
    );
  // §12.4: a version it does not know: use nothing, say so plainly, spell.
  if (!isVersion(json.version))
    return fail(
      "§12.4",
      `This file follows version ${typeof json.version === "string" ? json.version.slice(0, 16) : "(none)"} of the standard. This code reads 0.2, 0.3 and 0.4, so nothing in it is used.`,
      "version",
    );
  const version = json.version;
  // §1.2, §13.2: valid against the schema.
  const bad = check(schemaFor(version), json);
  if (bad.length) return { ok: false, problems: bad.map((p) => plain(p, json)) };

  const profile = json as unknown as Profile;
  const problems: Note[] = [];
  // §2 table, `id`: different from every other id in the profile.
  const ids = new Map<string, number>();
  profile.names.forEach((r, i) => {
    const seen = ids.get(r.id);
    if (seen !== undefined)
      problems.push({
        rule: "§2",
        path: `names[${i}].id`,
        message: `Record ${i + 1} (${r.name}) has the same id as record ${seen + 1}: ${r.id}.`,
      });
    else ids.set(r.id, i);
  });
  if (problems.length) return { ok: false, problems };

  return {
    ok: true,
    profile,
    version,
    expired: typeof profile.expires === "string" && profile.expires < (opts.today ?? today()),
    warnings: warnings(profile),
  };
}

const lang = (p: Profile, r: SignRecord): string => r.language ?? p.language;
const inUse = (r: SignRecord): boolean => r.status !== "retired" && r.until === undefined;
const key = (s: string): string => s.normalize("NFC").toLowerCase();

/** SHOULD rules. Breaking one does not make a bad file. */
function warnings(p: Profile): Note[] {
  const out: Note[] = [];
  // §2.3: at most one current record for the same name and sign language SHOULD be preferred.
  const preferred = new Map<string, number>();
  // §15.6: for one sign language and one setting, at most one record in use SHOULD list it in defaultFor.
  // Read per person: a profile's own records, or records about others sharing a written name.
  const defaults = new Map<string, number>();
  p.names.forEach((r, i) => {
    if (!inUse(r)) return;
    if (r.preferred) {
      const k = `${key(r.name)}|${lang(p, r)}|${r.self ? "self" : "other"}`;
      const at = preferred.get(k);
      if (at !== undefined)
        out.push({
          rule: "§2.3",
          path: `names[${i}].preferred`,
          message: `Records ${at + 1} and ${i + 1} are both marked preferred for ${r.name}. At most one should be.`,
        });
      else preferred.set(k, i);
    }
    for (const c of r.defaultFor ?? []) {
      const k = `${r.self ? "self" : key(r.name)}|${lang(p, r)}|${c}`;
      const at = defaults.get(k);
      if (at !== undefined)
        out.push({
          rule: "§15.6",
          path: `names[${i}].defaultFor`,
          message: `Records ${at + 1} and ${i + 1} are both the default for ${c}. At most one should be.`,
        });
      else defaults.set(k, i);
    }
  });
  return out;
}

export type Read =
  | (Extract<Validation, { ok: true }> & { text: string })
  | Extract<Validation, { ok: false }>;

/**
 * Read a file's bytes (or text) as a profile: the size limit (§1.3), UTF-8
 * with a byte order mark skipped (§1.1), JSON (§1.1), a key twice in one
 * object (§13.2, §13.3), then `validate`.
 */
export function readProfile(input: Uint8Array | string, opts: ValidateOptions = {}): Read {
  const bytes = typeof input === "string" ? utf8Encode(input) : input;
  // §1.3, §11.7: stop at the size limit.
  if (bytes.length > LIMITS.profileBytes)
    return {
      ok: false,
      problems: [{ rule: "§1.3", path: "", message: "This file is larger than a profile can be (8 MiB)." }],
    };
  const decoded = typeof input === "string" ? input.replace(/^\uFEFF/, "") : utf8Decode(bytes);
  if (decoded === null)
    return { ok: false, problems: [{ rule: "§1.1", path: "", message: "This file is not UTF-8 text." }] };
  let json: unknown;
  try {
    json = JSON.parse(decoded);
  } catch {
    return { ok: false, problems: [{ rule: "§13.2", path: "", message: "This file is not JSON." }] };
  }
  const twice = duplicateKey(decoded);
  if (twice !== null)
    return {
      ok: false,
      problems: [
        { rule: "§13.2", path: "", message: `This file has the key "${twice.slice(0, 64)}" twice in one object.` },
      ],
    };
  const v = validate(json, opts);
  return v.ok ? { ...v, text: decoded } : v;
}

/** register.json, index.json or log.json of a public register, against register.schema.json (§16, the files, rule 2). */
export function validateRegisterFile(
  json: unknown,
): { ok: true; file: "register" | "index" | "log" } | { ok: false; problems: Note[] } {
  if (!isObj(json) || json.standard !== STANDARD)
    return { ok: false, problems: [{ rule: "§16", path: "", message: "This is not a file of a sign names register." }] };
  const bad = check(REGISTER_SCHEMA, json);
  if (bad.length) return { ok: false, problems: bad.map((p) => plain(p, json)) };
  return { ok: true, file: json.file as "register" | "index" | "log" };
}

const NEW_IN_03 = [
  "contexts",
  "defaultFor",
  "from",
  "until",
  "givenOn",
  "givenAt",
  "historical",
  "attestations",
  "sources",
] as const;
const NEW_IN_04 = ["circleOnly", "selfUse"] as const;

/**
 * The lowest version a writer may write for this profile (§12.2): 0.4 for a
 * file that uses circleOnly or selfUse; 0.3 for one that uses anything else
 * new in 0.3; 0.2 otherwise. Writing the lowest lets the most apps read it.
 */
export function versionFor(p: Omit<Profile, "version">): Version {
  if (p.names.some((r) => NEW_IN_04.some((k) => k in r))) return "0.4";
  if (
    p.profile === "entry" ||
    // §1 table: a 0.2 file needs the owner's name; a 0.3 personal profile may leave it out.
    typeof p.owner.name !== "string" ||
    p.names.some(
      (r) =>
        r.form === "lexicalized" ||
        NEW_IN_03.some((k) => k in r) ||
        (r.motion !== undefined && "signer" in r.motion),
    )
  )
    return "0.3";
  return "0.2";
}
