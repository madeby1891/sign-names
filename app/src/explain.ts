// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// A choose() result in plain words, for the "How an app would sign this" panel.

import type { Choice, SourceInfo } from "../../packages/core/src/index.js";
import { spaced } from "./words.js";

const PAGE = "https://avatarwhosigns.com/build/sign-names/";

/** A link to the section a rule cites: "§6.3" → the page's #s6. */
export function ruleLink(rule: string): string | null {
  const m = /^§(\d+)/.exec(rule);
  return m ? `${PAGE}#s${m[1]}` : null;
}

const SOURCE_WORDS: Record<SourceInfo["kind"], string> = {
  person: "the person's own profile",
  user: "your profile",
  "register-self": "the person's own register entry",
  list: "a regional list you picked",
  register: "a register entry",
};

export function sourceWords(s: SourceInfo): string {
  return `${SOURCE_WORDS[s.kind]}${s.owner && s.kind !== "user" ? `, kept by ${s.owner}` : ""}${s.verification ? ` (checked: ${s.verification})` : ""}`;
}

export type Verdict = {
  /** "Sign", "Spell" or "Ask". */
  action: string;
  /** One line: what the app does. */
  headline: string;
  /** More detail, each its own short line. */
  details: string[];
};

export function verdict(c: Choice): Verdict {
  if (c.action === "sign") {
    const d: string[] = [];
    d.push(`The sign: ${c.record.description ?? "(no words given)"}`);
    d.push(`From ${sourceWords(c.source)}, record "${c.record.id}".`);
    if (c.others.length) d.push(`Other signs you can switch to: ${c.others.map((o) => o.record.id).join(", ")}.`);
    return {
      action: "Sign",
      headline: c.spellFirst ? `Spell ${spaced(c.letters)}, then sign the name.` : "Sign the name.",
      details: d,
    };
  }
  if (c.action === "spell")
    return { action: "Spell", headline: `Spell ${spaced(c.letters)}.`, details: [c.reason] };
  return {
    action: "Ask",
    headline: "Ask the user which one, or spell.",
    details: [c.reason, ...c.candidates.map((x) => `"${x.record.id}" from ${sourceWords(x.source)}`)],
  };
}
