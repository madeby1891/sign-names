// SPDX-License-Identifier: Apache-2.0
// spec/SPEC.md is generated from the page source, keeps every word of it, and is up to date.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
// @ts-expect-error: a plain .mjs tool with no type declarations
import { convert, decode, parse } from "../html-to-spec.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const html = readFileSync(root + "spec/source/sign-names.html", "utf8");
const md = readFileSync(root + "spec/SPEC.md", "utf8");

test("spec/SPEC.md is what tools/html-to-spec.mjs makes from spec/source/sign-names.html", () => {
  assert.equal(convert(html), md, "run: node tools/html-to-spec.mjs spec/source/sign-names.html");
});

/** The words of the page, in order: every text node except the site's navigation line. */
function pageWords(): string[] {
  type N = string | { tag: string; attrs: Record<string, string>; children: N[] };
  const out: string[] = [];
  // Inline tags join their text with no space; block tags and cells are separate words.
  const BLOCK = new Set(["p", "li", "td", "th", "tr", "h1", "h2", "h3", "h4", "pre", "ol", "ul", "table", "div", "section", "blockquote"]);
  const walk = (n: N) => {
    if (typeof n === "string") out.push(decode(n));
    else if (!(n.tag === "p" && n.attrs.class === "crumbs")) {
      if (BLOCK.has(n.tag)) out.push(" ");
      n.children.forEach(walk);
      if (BLOCK.has(n.tag)) out.push(" ");
    }
  };
  walk(parse(html));
  return words(out.join(""));
}
/** The words of SPEC.md, with its own header and the Markdown marks taken away. */
function specWords(): string[] {
  const body = md
    .split("\n")
    .filter((l) => !/^> (This is a Markdown copy|Draft \d|The text is licensed)/.test(l) && !l.startsWith("<!-- Generated"))
    .map((l) => l.replace(/^\s*(#+|>|-|\d+\.)\s/, "").replace(/^\|( --- \|)+$/, "").replace(/^```\w*$/, ""))
    .join("\n")
    .replace(/<a id="[^"]*"><\/a>/g, "")
    .replace(/<\/?sup>|<a href="[^"]*">|<\/a>/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|`|\\(?=[*_\\`|])/g, "")
    .replace(/(^|\s)\|(?=\s|$)/g, " ");
  return words(body);
}
const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);

test("spec/SPEC.md keeps every word of the page, in order", () => {
  const a = pageWords();
  const b = specWords();
  const at = a.findIndex((w, i) => w !== b[i]);
  assert.equal(at, -1, `first difference at word ${at}: page "${a.slice(at - 3, at + 5).join(" ")}" / spec "${b.slice(at - 3, at + 5).join(" ")}"`);
  assert.equal(a.length, b.length);
});
