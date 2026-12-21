#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// Converts the canonical page's HTML source into spec/SPEC.md, so the
// Markdown copy can be made again whenever the page changes.
//
//   node tools/html-to-spec.mjs <path-to-sign-names.html> [out.md]
//
// It reads the small set of HTML the page uses (headings, paragraphs, lists,
// tables, code, links, superscripts, a blockquote). It keeps every word: it
// does not reword, reorder or drop text. Links relative to the page become
// absolute addresses on avatarwhosigns.com; links inside the page (#s6) keep
// working because every element id becomes an anchor. Zero dependencies.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CANONICAL = "https://avatarwhosigns.com/build/sign-names/";

const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0",
  ldquo: "\u201c", rdquo: "\u201d", lsquo: "\u2018", rsquo: "\u2019",
  ndash: "\u2013", mdash: "\u2014", hellip: "\u2026", copy: "\u00a9",
  ouml: "\u00f6", iacute: "\u00ed", eacute: "\u00e9", aacute: "\u00e1", uuml: "\u00fc",
};
export const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1));
    const v = ENTITIES[e.toLowerCase()];
    if (v === undefined) throw new Error(`Unknown entity ${m}: add it to ENTITIES.`);
    return v;
  });

const VOID = new Set(["br", "hr", "img", "meta", "link", "input"]);

/** A tree of { tag, attrs, children } and strings. */
export function parse(html) {
  const root = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\/([a-z0-9]+)\s*>|<([a-z0-9]+)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/gi;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[0].startsWith("<!--")) continue;
    if (m[1]) {
      const tag = m[1].toLowerCase();
      const at = stack.map((n) => n.tag).lastIndexOf(tag);
      if (at < 1) throw new Error(`Unmatched </${tag}> at ${m.index}`);
      stack.length = at;
    } else if (m[2]) {
      const tag = m[2].toLowerCase();
      const attrs = {};
      for (const a of m[3].matchAll(/([a-z-]+)(?:="([^"]*)")?/gi)) attrs[a[1].toLowerCase()] = decode(a[2] ?? "");
      const node = { tag, attrs, children: [] };
      top.children.push(node);
      if (!VOID.has(tag) && !m[0].endsWith("/>")) stack.push(node);
    } else top.children.push(m[4]);
  }
  if (stack.length !== 1) throw new Error(`Unclosed <${stack[stack.length - 1].tag}>`);
  return root;
}

const href = (h) => (h.startsWith("#") || /^[a-z]+:/i.test(h) ? h : new URL(h, CANONICAL).href);
const textOf = (n) => (typeof n === "string" ? decode(n) : n.children.map(textOf).join(""));
const anchor = (n) => (n.attrs?.id ? `<a id="${n.attrs.id}"></a>` : "");

/** Inline Markdown for a node's children, whitespace collapsed. */
function inline(nodes) {
  let out = "";
  for (const n of nodes) {
    if (typeof n === "string") {
      out += decode(n).replace(/\s+/g, " ").replace(/([*_\\`|])/g, "\\$1");
      continue;
    }
    const inner = () => inline(n.children);
    switch (n.tag) {
      case "b":
      case "strong":
        out += `**${inner().trim()}**`;
        break;
      case "i":
      case "em":
        out += `*${inner().trim()}*`;
        break;
      case "code": {
        const t = textOf(n);
        out += t.includes("`") ? `\`\` ${t} \`\`` : `\`${t}\``;
        break;
      }
      case "a":
        out += n.attrs.href ? `[${inner()}](${href(n.attrs.href)})` : inner();
        break;
      case "sup":
        // Raw HTML, so the reference links work inside a superscript on every renderer.
        out += `<sup>${n.children
          .map((c) => (typeof c === "string" ? decode(c) : c.tag === "a" ? `<a href="${href(c.attrs.href)}">${textOf(c)}</a>` : textOf(c)))
          .join("")}</sup>`;
        break;
      case "br":
        out += "  \n";
        break;
      default:
        out += inner();
    }
  }
  return out;
}

const BLOCK = new Set(["p", "h1", "h2", "h3", "h4", "ol", "ul", "pre", "table", "blockquote", "div", "section"]);

/** Block Markdown: an array of blocks, joined by blank lines. */
function blocks(nodes) {
  const out = [];
  let run = [];
  const flush = () => {
    const t = inline(run).trim();
    if (t) out.push(t);
    run = [];
  };
  for (const n of nodes) {
    if (typeof n === "string" || !BLOCK.has(n.tag)) {
      run.push(n);
      continue;
    }
    flush();
    switch (n.tag) {
      case "section":
      case "div":
        out.push(...blocks(n.children));
        break;
      case "p":
        if (n.attrs.class === "crumbs") break; // site navigation, not text of the standard
        out.push(anchor(n) + inline(n.children).trim());
        break;
      case "h1":
      case "h2":
      case "h3":
      case "h4":
        out.push(`${"#".repeat(+n.tag[1])} ${anchor(n)}${inline(n.children).trim()}`);
        break;
      case "ol":
      case "ul":
        out.push(list(n, ""));
        break;
      case "pre": {
        const code = textOf(n).replace(/\n+$/, "");
        const fence = code.includes("```") ? "````" : "```";
        out.push(`${fence}${/^\s*[[{"]/.test(code) ? "json" : ""}\n${code}\n${fence}`);
        break;
      }
      case "blockquote":
        out.push(blocks(n.children).map((b) => b.split("\n").map((l) => `> ${l}`).join("\n")).join("\n>\n"));
        break;
      case "table":
        out.push(table(n));
        break;
    }
  }
  flush();
  return out;
}

function list(n, indent) {
  const ordered = n.tag === "ol";
  const items = n.children.filter((c) => typeof c !== "string" && c.tag === "li");
  return items
    .map((li, i) => {
      const marker = ordered ? `${i + 1}.` : "-";
      const pad = indent + " ".repeat(marker.length + 1);
      const own = li.children.filter((c) => typeof c === "string" || (c.tag !== "ol" && c.tag !== "ul"));
      const nested = li.children.filter((c) => typeof c !== "string" && (c.tag === "ol" || c.tag === "ul"));
      let s = `${indent}${marker} ${anchor(li)}${inline(own).trim()}`;
      for (const sub of nested) s += `\n${list(sub, pad)}`;
      return s;
    })
    .join("\n");
}

function table(n) {
  const rows = [];
  const walk = (x) => {
    for (const c of x.children) if (typeof c !== "string") c.tag === "tr" ? rows.push(c) : walk(c);
  };
  walk(n);
  const cells = (tr) =>
    tr.children.filter((c) => typeof c !== "string" && (c.tag === "td" || c.tag === "th")).map((c) => inline(c.children).trim());
  const [head, ...body] = rows.map(cells);
  if (!head) return "";
  return [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...body.map((r) => `| ${r.join(" | ")} |`)].join("\n");
}

export function convert(html) {
  const draft = /Draft (\d+\.\d+), ([A-Z][a-z]+ \d{4})/.exec(html);
  if (!draft) throw new Error("The page does not say its draft and date (Draft 0.4, December 2026).");
  const body = blocks(parse(html).children);
  const header = [
    `<!-- Generated by tools/html-to-spec.mjs from the page source. Do not edit by hand. -->`,
    `> This is a Markdown copy of the standard. The canonical copy is ${CANONICAL} .`,
    `> Draft ${draft[1]}, ${draft[2]}. Where the two differ, the page is canonical.`,
    `> The text is licensed under CC BY 4.0: see [LICENSE.md](LICENSE.md).`,
  ].join("\n");
  // The page's h1 first, then the header note, then the rest.
  const [h1, ...rest] = body;
  return `${h1}\n\n${header}\n\n${rest.join("\n\n")}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [src, out = fileURLToPath(new URL("../spec/SPEC.md", import.meta.url))] = process.argv.slice(2);
  if (!src) {
    console.error("usage: node tools/html-to-spec.mjs <path-to-sign-names.html> [out.md]");
    process.exit(2);
  }
  writeFileSync(out, convert(readFileSync(src, "utf8")));
  console.log(`Wrote ${out}`);
}
