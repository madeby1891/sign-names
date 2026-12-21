// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// The sign-names command. A thin wrapper over @sign-names/core. No dependencies.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  CONTEXTS,
  SHARES,
  choose,
  exportFor,
  exportPrivateKey,
  generateKeys,
  importPrivateKey,
  profileText,
  publicKeyFromJwk,
  readProfile,
  signBytes,
  signatureState,
  utf8Encode,
  validateRegisterFile,
  type Choice,
  type ChooseRequest,
  type Context,
  type Held,
  type Profile,
  type Share,
  type ViewerGroup,
} from "@sign-names/core";

export type IO = { out: (s: string) => void; err: (s: string) => void };
const std: IO = { out: (s) => process.stdout.write(s + "\n"), err: (s) => process.stderr.write(s + "\n") };

export const USAGE = `sign-names: tools for Sign Names, an open standard by Anthony Mowl.
https://avatarwhosigns.com/build/sign-names/

  sign-names validate <file>...
      Check profiles, register entries and register files. Exit 1 if any is bad.

  sign-names choose --name "Tobias" --profile <file> [options]
      How an app would sign a name (section 6). Options:
        --profile <file>    the user's own profile (the signer signs for them)
        --person <file>     the named person's own profile, in hand
        --list <file>       a regional list the user picked (repeat, in order)
        --register <file>   a register entry from a register the user picked (repeat)
        --viewer <groups>   public, family, community, or family,community. Default: public
        --setting <s>       ${CONTEXTS.join(", ")}. Default: not known
        --circle "<words>"  the circle the owner placed this audience in
        --language <code>   the sign language in use. Default: the profile's
        --introduce         the user introduces themself (--name may be left out)
        --knows             the viewer has seen this sign name before
        --mixed             the audience is mixed or not known for sure
        --ambiguous         the name could mean more than one person here
        --today YYYY-MM-DD  --json

  sign-names export --share public[,family,community,private] <file>
      Print a copy with only the records at those share levels (section 11).

  sign-names keygen [--out sign-names.key.json]
      Make an Ed25519 key pair. Keep the key file private.
  sign-names sign --key <keyfile> <file>
      Put the public key in owner.key, then write <file>.sig (section 11).
  sign-names verify <file> [--sig <file.sig>]
      Check the signature. Exit 0 only when it is good.
`;

type Args = { _: string[]; flags: Map<string, string[]> };
const BOOL = new Set(["introduce", "knows", "mixed", "ambiguous", "json", "force", "help"]);

function parse(argv: readonly string[]): Args {
  const a: Args = { _: [], flags: new Map() };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i]!;
    if (t.startsWith("--")) {
      const [k, inline] = t.slice(2).split(/=(.*)/s);
      const v = inline ?? (BOOL.has(k!) ? "true" : argv[++i]);
      if (v === undefined) throw new UsageError(`--${k} needs a value.`);
      a.flags.set(k!, [...(a.flags.get(k!) ?? []), v]);
    } else a._.push(t);
  }
  return a;
}
const one = (a: Args, k: string): string | undefined => a.flags.get(k)?.at(-1);
const all = (a: Args, k: string): string[] => a.flags.get(k) ?? [];
const has = (a: Args, k: string): boolean => a.flags.has(k);

class UsageError extends Error {}

function load(path: string, today?: string): { profile: Profile; bytes: Uint8Array } {
  const bytes = new Uint8Array(readFileSync(path));
  const r = readProfile(bytes, today ? { today } : {});
  if (!r.ok) throw new UsageError(`${path} is not a good file:\n${r.problems.map((p) => `  ${p.rule} ${p.message}`).join("\n")}`);
  return { profile: r.profile, bytes };
}

const spaced = (s: string) => [...s.toUpperCase()].join("-");

function describe(c: Choice): string {
  const lines: string[] = [];
  const src = (s: { kind: string; owner?: string; verification?: string }) =>
    `${s.kind}${s.owner ? `, kept by ${s.owner}` : ""}${s.verification ? `, verification ${s.verification}` : ""}`;
  if (c.action === "sign") {
    lines.push(`SIGN  "${c.record.id}" (${c.record.name}) from ${src(c.source)}`);
    if (c.spellFirst) lines.push(`      spell first: ${spaced(c.letters)}, then the sign`);
    if (c.record.description) lines.push(`      the sign, in the owner's words: ${c.record.description}`);
    for (const o of c.others) lines.push(`      also: "${o.record.id}" from ${src(o.source)}`);
  } else if (c.action === "spell") {
    lines.push(`SPELL ${spaced(c.letters)}`, `      ${c.reason}`);
  } else {
    lines.push(`ASK   ${c.reason}`);
    for (const o of c.candidates) lines.push(`      "${o.record.id}" (${o.record.name}) from ${src(o.source)}`);
  }
  lines.push("Why:");
  for (const s of c.trace) lines.push(`  ${s.rule.padEnd(7)} ${s.text}`);
  return lines.join("\n");
}

export async function run(argv: readonly string[], io: IO = std): Promise<number> {
  try {
    const a = parse(argv);
    const [cmd, ...rest] = a._;
    if (!cmd || has(a, "help")) {
      io.out(USAGE);
      return cmd ? 0 : 2;
    }
    const today = one(a, "today");

    if (cmd === "validate") {
      if (!rest.length) throw new UsageError("Name at least one file.");
      let bad = 0;
      for (const f of rest) {
        const bytes = new Uint8Array(readFileSync(f));
        const r = readProfile(bytes, today ? { today } : {});
        if (r.ok) {
          io.out(`ok    ${f} (version ${r.version}, ${r.profile.profile}, ${r.profile.names.length} records)${r.expired ? " expired: no app signs from it (section 4.5)" : ""}`);
          for (const w of r.warnings) io.out(`      warning ${w.rule} ${w.message}`);
          continue;
        }
        // Not a profile: perhaps register.json, index.json or log.json of a register.
        let json: unknown;
        try {
          json = JSON.parse(new TextDecoder().decode(bytes));
        } catch {
          json = undefined;
        }
        const reg = typeof json === "object" && json && "file" in json ? validateRegisterFile(json) : undefined;
        if (reg?.ok) {
          io.out(`ok    ${f} (register ${reg.file} file)`);
          continue;
        }
        bad++;
        io.out(`BAD   ${f}`);
        for (const p of reg && !reg.ok ? reg.problems : r.problems) io.out(`      ${p.rule} ${p.message}`);
      }
      return bad ? 1 : 0;
    }

    if (cmd === "choose") {
      const held = (path: string): Held => ({ profile: load(path, today).profile });
      const viewer = (one(a, "viewer") ?? "public")
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && s !== "public");
      for (const v of viewer) if (v !== "family" && v !== "community") throw new UsageError(`--viewer is public, family or community, not ${v}.`);
      const setting = one(a, "setting");
      if (setting && !(CONTEXTS as readonly string[]).includes(setting)) throw new UsageError(`--setting is one of ${CONTEXTS.join(", ")}.`);
      const req: ChooseRequest = {
        ...(one(a, "name") ? { name: one(a, "name")! } : {}),
        ...(one(a, "language") ? { language: one(a, "language")! } : {}),
        ...(viewer.length ? { viewer: viewer as ViewerGroup[] } : {}),
        ...(setting ? { setting: setting as Context } : {}),
        ...(one(a, "circle") ? { circle: one(a, "circle")! } : {}),
        ...(today ? { today } : {}),
        introduction: has(a, "introduce"),
        viewerKnowsSign: has(a, "knows"),
        mixed: has(a, "mixed"),
        ambiguous: has(a, "ambiguous"),
      };
      if (!req.name && !req.introduction) throw new UsageError("choose needs --name, or --introduce.");
      const profile = one(a, "profile");
      const person = one(a, "person");
      const c = choose(req, {
        ...(profile ? { user: held(profile) } : {}),
        ...(person ? { person: held(person) } : {}),
        lists: all(a, "list").map(held),
        registers: all(a, "register").map(held),
      });
      io.out(has(a, "json") ? JSON.stringify(c, null, 2) : describe(c));
      return 0;
    }

    if (cmd === "export") {
      const file = rest[0];
      const shares = (one(a, "share") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (!file || !shares.length) throw new UsageError("export needs --share and a file.");
      for (const s of shares) if (!(SHARES as readonly string[]).includes(s)) throw new UsageError(`--share is from ${SHARES.join(", ")}.`);
      io.out(profileText(exportFor(load(file, today).profile, shares as Share[])).trimEnd());
      return 0;
    }

    if (cmd === "keygen") {
      const out = one(a, "out") ?? "sign-names.key.json";
      if (existsSync(out) && !has(a, "force")) throw new UsageError(`${out} already exists. Use --force to replace it.`);
      const keys = await generateKeys(true);
      const jwk = await exportPrivateKey(keys.pair.privateKey);
      writeFileSync(out, JSON.stringify(jwk) + "\n", { mode: 0o600 });
      io.out(`Wrote the private key to ${out}. Keep it private.`);
      io.out(`Public key, for owner.key: ${keys.publicKey}`);
      return 0;
    }

    if (cmd === "sign") {
      const file = rest[0];
      const keyFile = one(a, "key");
      if (!file || !keyFile) throw new UsageError("sign needs --key and a file.");
      const jwk = JSON.parse(readFileSync(keyFile, "utf8")) as JsonWebKey;
      const pub = publicKeyFromJwk(jwk);
      let { profile, bytes } = load(file, today);
      if (profile.owner.key !== pub) {
        profile.owner.key = pub;
        const text = profileText(profile);
        const again = readProfile(text);
        if (!again.ok) throw new UsageError(`With the key added, the file is not good: ${again.problems[0]!.message}`);
        writeFileSync(file, text);
        bytes = utf8Encode(text);
        io.out(`Put the public key in owner.key in ${file}.`);
      }
      const sig = await signBytes(bytes, await importPrivateKey(jwk));
      writeFileSync(`${file}.sig`, sig + "\n");
      io.out(`Wrote ${file}.sig`);
      return 0;
    }

    if (cmd === "verify") {
      const file = rest[0];
      if (!file) throw new UsageError("verify needs a file.");
      const sigPath = one(a, "sig") ?? `${file}.sig`;
      const { profile, bytes } = load(file, today);
      const sig = existsSync(sigPath) ? readFileSync(sigPath, "utf8") : undefined;
      const state = await signatureState(bytes, profile, sig);
      const words = {
        good: `good: ${file} is signed by ${profile.owner.key}`,
        bad: `BAD: the signature in ${sigPath} does not match ${file}`,
        missing: `missing: ${file} has a key but there is no ${sigPath}`,
        unsigned: `unsigned: ${file} has no owner.key`,
      } as const;
      io.out(words[state]);
      return state === "good" ? 0 : 1;
    }

    throw new UsageError(`Unknown command: ${cmd}`);
  } catch (e) {
    if (e instanceof UsageError) {
      io.err(e.message);
      return 2;
    }
    io.err(e instanceof Error ? e.message : String(e));
    return 1;
  }
}
