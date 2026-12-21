// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
// Copied from the Space Is Silent implementation by the same author.
// Changed here: boolean schemas (`true` passes anything, `false` nothing), which
// register.schema.json uses for properties checked elsewhere.
/**
 * A JSON Schema (2020-12) checker for the keywords the sign names schema uses,
 * so the game checks a profile against the published schema.json itself and
 * needs no package: $ref (to #/$defs), type, const, enum, required,
 * properties, patternProperties, additionalProperties, items, minItems, maxItems, contains,
 * uniqueItems, minLength, maxLength, pattern, minimum, maximum, format "date",
 * allOf, anyOf, oneOf, not, if/then. Annotations (description, default,
 * contentEncoding...) are read past. A keyword it does not know fails the
 * check, so a schema it cannot fully read never passes a file.
 *
 * Pure. Returns the problems found, each with where it is and, for a rule
 * inside allOf, the rule's own description.
 */
export type Schema = { [k: string]: unknown };
export type Problem = { path: (string | number)[]; keyword: string; message: string };

const ANNOTATIONS = new Set([
  "$schema",
  "$id",
  "$defs",
  "title",
  "description",
  "default",
  "contentEncoding",
  "contentMediaType",
  "examples",
  "$comment",
]);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const typeOk = (t: string, v: unknown): boolean =>
  t === "object"
    ? isObj(v)
    : t === "array"
      ? Array.isArray(v)
      : t === "string"
        ? typeof v === "string"
        : t === "integer"
          ? Number.isInteger(v)
          : t === "number"
            ? typeof v === "number" && Number.isFinite(v)
            : t === "boolean"
              ? typeof v === "boolean"
              : t === "null"
                ? v === null
                : false;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const realDate = (s: string): boolean => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return (
    d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!
  );
};
const regexCache = new Map<string, RegExp>();
const re = (p: string): RegExp => {
  let r = regexCache.get(p);
  if (!r) regexCache.set(p, (r = new RegExp(p, "u")));
  return r;
};
/** string length as JSON Schema counts it: code points */
const chars = (s: string): number => [...s].length;

export function check(
  schema: Schema | boolean,
  value: unknown,
  root: Schema = schema as Schema,
  path: (string | number)[] = [],
): Problem[] {
  if (schema === true) return [];
  if (schema === false) return [{ path, keyword: "false", message: "is not allowed here" }];
  const out: Problem[] = [];
  const bad = (keyword: string, message: string, at = path) =>
    out.push({ path: at, keyword, message });
  for (const [k, s] of Object.entries(schema)) {
    if (ANNOTATIONS.has(k)) continue;
    switch (k) {
      case "$ref": {
        const name = typeof s === "string" && s.startsWith("#/$defs/") ? s.slice(8) : null;
        const target = name
          ? (root.$defs as Record<string, Schema> | undefined)?.[name]
          : undefined;
        if (!target) bad(k, `cannot follow ${String(s)}`);
        else out.push(...check(target, value, root, path));
        break;
      }
      case "type":
        if (!(Array.isArray(s) ? s : [s]).some((t) => typeOk(t as string, value)))
          bad(k, `is not ${String(s)}`);
        break;
      case "const":
        if (!same(value, s)) bad(k, `is not ${JSON.stringify(s)}`);
        break;
      case "enum":
        if (!(s as unknown[]).some((e) => same(e, value)))
          bad(k, `is not one of ${(s as unknown[]).join(", ")}`);
        break;
      case "required":
        if (isObj(value)) for (const r of s as string[]) if (!(r in value)) bad(k, `needs ${r}`);
        break;
      case "properties":
      case "patternProperties":
      case "if":
      case "then":
      case "else":
        break; // handled with additionalProperties / below
      case "additionalProperties":
        break;
      case "items":
        if (Array.isArray(value))
          value.forEach((v, i) => out.push(...check(s as Schema, v, root, [...path, i])));
        break;
      case "minItems":
        if (Array.isArray(value) && value.length < (s as number))
          bad(k, `holds fewer than ${String(s)}`);
        break;
      case "contains":
        if (Array.isArray(value) && !value.some((v) => !check(s as Schema, v, root).length))
          bad(k, "does not hold what the standard needs");
        break;
      case "maxItems":
        if (Array.isArray(value) && value.length > (s as number))
          bad(k, `holds more than ${String(s)}`);
        break;
      case "uniqueItems":
        if (
          s === true &&
          Array.isArray(value) &&
          new Set(value.map((v) => JSON.stringify(v))).size !== value.length
        )
          bad(k, "holds the same thing twice");
        break;
      case "minLength":
        if (typeof value === "string" && chars(value) < (s as number)) bad(k, "is too short");
        break;
      case "maxLength":
        if (typeof value === "string" && chars(value) > (s as number)) bad(k, "is too long");
        break;
      case "pattern":
        if (typeof value === "string" && !re(s as string).test(value))
          bad(k, "is not written the way the standard says");
        break;
      case "minimum":
        if (typeof value === "number" && value < (s as number)) bad(k, `is less than ${String(s)}`);
        break;
      case "maximum":
        if (typeof value === "number" && value > (s as number)) bad(k, `is more than ${String(s)}`);
        break;
      case "format":
        if (s === "date" && typeof value === "string" && !realDate(value)) bad(k, "is not a date");
        break;
      case "allOf":
        for (const sub of s as Schema[]) {
          const p = check(sub, value, root, path);
          // a rule with words of its own is named by them
          if (p.length && typeof sub.description === "string") bad(k, sub.description, p[0]!.path);
          else out.push(...p);
        }
        break;
      case "anyOf":
        if (!(s as Schema[]).some((sub) => !check(sub, value, root, path).length))
          bad(k, "does not match any of the forms the standard allows");
        break;
      case "oneOf":
        if ((s as Schema[]).filter((sub) => !check(sub, value, root, path).length).length !== 1)
          bad(k, "must match exactly one of the forms the standard allows");
        break;
      case "not":
        if (!check(s as Schema, value, root, path).length)
          bad(k, "is a form the standard does not allow");
        break;
      default:
        bad(k, `the checker does not know the keyword ${k}`);
    }
  }
  // properties, patternProperties and additionalProperties together
  if (
    isObj(value) &&
    ("properties" in schema || "patternProperties" in schema || "additionalProperties" in schema)
  ) {
    const props = (schema.properties as Record<string, Schema> | undefined) ?? {};
    const pats = Object.entries(
      (schema.patternProperties as Record<string, Schema> | undefined) ?? {},
    );
    for (const [key, v] of Object.entries(value)) {
      let seen = false;
      if (Object.prototype.hasOwnProperty.call(props, key)) {
        seen = true;
        out.push(...check(props[key]!, v, root, [...path, key]));
      }
      for (const [p, sub] of pats)
        if (re(p).test(key)) {
          seen = true;
          out.push(...check(sub, v, root, [...path, key]));
        }
      if (!seen && schema.additionalProperties === false)
        bad("additionalProperties", `has a field the standard does not have: ${key}`, [
          ...path,
          key,
        ]);
    }
  }
  // if / then / else
  if ("if" in schema) {
    const holds = !check(schema.if as Schema, value, root, path).length;
    const next = holds ? schema.then : schema.else;
    if (next) out.push(...check(next as Schema, value, root, path));
  }
  return out;
}
