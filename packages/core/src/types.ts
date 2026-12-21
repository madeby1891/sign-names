// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/

/** This page's address: the `standard` field (§1). */
export const STANDARD = "https://avatarwhosigns.com/build/sign-names/";
/** The data terms (§5). Every profile carries this and every copy keeps it. */
export const TERMS = "https://avatarwhosigns.com/build/sign-names/#terms";
/** The motion format (§10). */
export const MOTION_FORMAT = "https://avatarwhosigns.com/build/motion/";
/** The file name a profile SHOULD have (§1.5). */
export const FILE_NAME = "sign-names.json";
/** The detached signature beside it (§11.8). */
export const SIGNATURE_FILE_NAME = "sign-names.json.sig";

/** Size limits from §1.3 and §10.7. */
export const LIMITS = {
  profileBytes: 8 * 1024 * 1024,
  records: 5000,
  motionBytes: 512 * 1024,
} as const;

/** The versions this code was built for (§12.1, §12.2). */
export const VERSIONS = ["0.2", "0.3", "0.4"] as const;
export type Version = (typeof VERSIONS)[number];

export const KINDS = ["person", "place", "organization", "product", "word", "other"] as const;
export const FORMS = ["spelled", "lexicalized", "initialized", "descriptive", "other"] as const;
export const SHARES = ["private", "family", "community", "public"] as const;
export const CONTEXTS = ["home", "family", "school", "friends", "work", "community", "public"] as const;
export const ORIGINS = ["community", "family", "homesign", "self", "other"] as const;

export type Kind = (typeof KINDS)[number];
export type Form = (typeof FORMS)[number];
export type Share = (typeof SHARES)[number];
/** A setting (§15). */
export type Context = (typeof CONTEXTS)[number];
export type Origin = (typeof ORIGINS)[number];

/** `x-` fields: anyone may add them; an app keeps the ones it does not know (§12.5). */
export type Extensions = { [k: `x-${string}`]: unknown };

/** §10: exactly one of `data` or `href`. */
export type Motion = {
  data?: string;
  href?: string;
  format: typeof MOTION_FORMAT;
  formatVersion?: string;
  sha256: string;
  bytes: number;
  face?: boolean;
  signer?: string;
} & Extensions;

/** One record (§2). Field names and meanings are the standard's. */
export type SignRecord = {
  id: string;
  name: string;
  aliases?: string[];
  lang?: string;
  spelling?: string;
  kind: Kind;
  self?: boolean;
  language?: string;
  form: Form;
  letters?: string;
  description?: string;
  motion?: Motion;
  region?: string;
  where?: string;
  origin?: Origin;
  givenBy?: string;
  circle?: string;
  circleOnly?: boolean;
  selfUse?: boolean;
  preferred?: boolean;
  contexts?: Context[];
  defaultFor?: Context[];
  from?: string;
  until?: string;
  givenOn?: string;
  givenAt?: string;
  status?: "current" | "retired";
  retiredOn?: string;
  replacedBy?: string;
  share: Share;
  training?: boolean;
  subjectConsent?: boolean;
  publicFigure?: boolean;
  historical?: boolean;
  attestations?: Record<string, unknown>[];
  sources?: Record<string, unknown>[];
} & Extensions;

export type Owner = {
  name?: string;
  url?: string;
  minor?: boolean;
  memorial?: boolean;
  /** `ed25519:` and the public key in base64url (§11.8). */
  key?: string;
} & Extensions;

/** A profile (§1). `personal`, `regional` or `entry`. */
export type Profile = {
  standard: typeof STANDARD;
  version: Version;
  profile: "personal" | "regional" | "entry";
  id?: string;
  owner: Owner;
  steward?: { name: string; role: "guardian" | "representative" | "family" };
  language: string;
  writtenLanguage?: string;
  regions?: string[];
  lists?: string[];
  updated: string;
  expires?: string;
  training: false;
  terms: typeof TERMS;
  names: SignRecord[];
  subject?: Record<string, unknown>;
  listing?: {
    register?: string;
    entry?: string;
    by?: string;
    basis?: "consent" | "publicFigure" | "historical" | "notPersonal";
    verification?: "self" | "steward" | "attested" | "documented" | "unverified";
    disputed?: boolean;
    [k: string]: unknown;
  };
} & Extensions;
