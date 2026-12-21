// SPDX-License-Identifier: Apache-2.0
// Test helpers: small profiles built in code, each checked against the schema
// before a test uses it, so a test never rests on a bad file.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { STANDARD, TERMS, validate, type Profile, type SignRecord } from "@sign-names/core";

export const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const TODAY = "2026-12-21";

export const example = (path: string): Profile => JSON.parse(readFileSync(ROOT + "examples/" + path, "utf8")) as Profile;

/** A record with the fields every record needs. */
export function rec(id: string, name: string, more: Partial<SignRecord> = {}): SignRecord {
  const r: SignRecord = { id, name, kind: "person", form: "other", description: `The sign for ${name}.`, share: "public", ...more };
  if (r.form === "spelled" && !("description" in more)) delete r.description;
  return r;
}

/** A personal profile (0.4), checked against the schema. */
export function personal(names: SignRecord[], more: Partial<Profile> = {}): Profile {
  return good({
    standard: STANDARD,
    version: "0.4",
    profile: "personal",
    owner: { name: "Test Owner" },
    language: "ase",
    regions: ["US"],
    updated: TODAY,
    training: false,
    terms: TERMS,
    names,
    ...more,
  });
}

/** A regional list, checked against the schema. */
export function regional(owner: string, names: SignRecord[]): Profile {
  return good({
    standard: STANDARD,
    version: "0.3",
    profile: "regional",
    id: `https://${owner.toLowerCase().replace(/[^a-z]+/g, "-")}.example/sign-names.json`,
    owner: { name: owner },
    language: "ase",
    updated: TODAY,
    training: false,
    terms: TERMS,
    names,
  });
}

/** A register entry, checked against the schema. */
export function entry(slug: string, verification: "self" | "attested", subjectName: string, names: SignRecord[]): Profile {
  const self = verification === "self";
  return good({
    standard: STANDARD,
    version: "0.4",
    profile: "entry",
    id: `https://register.example/sign-names/entries/${slug}.json`,
    owner: { name: self ? subjectName : "Test Deaf Club" },
    subject: { name: subjectName, kind: "person", about: "A person in a test." },
    listing: {
      register: "https://register.example/sign-names/",
      entry: slug,
      by: self ? "self" : "community",
      basis: self ? "consent" : "publicFigure",
      verification,
      listed: TODAY,
      ...(self ? { consent: { given: TODAY, by: "self", motion: false } } : {}),
    },
    language: "ase",
    updated: TODAY,
    training: false,
    terms: TERMS,
    names,
  });
}

export function good(p: Profile): Profile {
  const v = validate(p, { today: TODAY });
  assert.ok(v.ok, `test fixture is not a good file: ${v.ok ? "" : JSON.stringify(v.problems)}`);
  return p;
}
