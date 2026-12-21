// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// The words the app uses for the standard's values. Short and plain.

import type { Context, Form, Kind, Origin, Share } from "../../packages/core/src/index.js";

export const SHARE_WORDS: Record<Share, { label: string; about: string }> = {
  private: { label: "Only me", about: "Stays on your devices. No app signs it to anyone." },
  family: { label: "Family", about: "The people you mark as family or household." },
  community: { label: "People I pick", about: "Friends, a class, a Deaf club, a workplace." },
  public: { label: "Everyone", about: "Anyone. Only these may go on a public web address." },
};

export const FORM_WORDS: Record<Form, { label: string; about: string }> = {
  spelled: { label: "Spelled", about: "No sign. Fingerspell it." },
  initialized: { label: "Built on a letter", about: "Like A tapped on the chest." },
  lexicalized: { label: "A spelling worn into one movement", about: "The letters run together into a sign of their own." },
  descriptive: { label: "Describes how someone or something looks or acts", about: "" },
  other: { label: "Another kind of sign", about: "" },
};

export const KIND_WORDS: Record<Kind, string> = {
  person: "Person",
  place: "Place",
  organization: "Organization",
  product: "Product",
  word: "Word",
  other: "Something else",
};

export const CONTEXT_WORDS: Record<Context, string> = {
  home: "Home",
  family: "Family",
  school: "School",
  friends: "Friends",
  work: "Work",
  community: "Deaf community",
  public: "Anywhere",
};

export const ORIGIN_WORDS: Record<Origin, string> = {
  community: "Given by Deaf community members",
  family: "Made up in my family",
  homesign: "A home sign",
  self: "My own sign",
  other: "Somewhere else",
};

/** Sign languages offered by name. Any ISO 639-3 code can be typed. */
export const SIGN_LANGUAGES: readonly [string, string][] = [
  ["ase", "American Sign Language (ASL)"],
  ["bfi", "British Sign Language (BSL)"],
  ["asf", "Auslan"],
  ["nzs", "New Zealand Sign Language"],
  ["isg", "Irish Sign Language"],
  ["fsl", "French Sign Language (LSF)"],
  ["fcs", "Quebec Sign Language (LSQ)"],
  ["gsg", "German Sign Language (DGS)"],
  ["jsl", "Japanese Sign Language"],
  ["mfs", "Mexican Sign Language (LSM)"],
];

export const languageName = (code: string): string => SIGN_LANGUAGES.find(([c]) => c === code)?.[1] ?? code;

/** Letters as they are fingerspelled: A-N-T-H-O-N-Y. */
export const spaced = (s: string): string =>
  [...s.normalize("NFC").replace(/[\s'’.\-]/g, "")].map((c) => c.toLocaleUpperCase()).join("-");
