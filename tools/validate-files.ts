// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// CI check: every file in examples/ is good, register files are valid, each
// index line's sha256 matches its entry file's exact bytes (§16, the files,
// rule 4), and schema/ parses. Exit 1 on any problem.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { readProfile, sha256Hex, validateRegisterFile } from "@sign-names/core";

const root = fileURLToPath(new URL("..", import.meta.url));
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith(".json") ? [join(d, f)] : []));
let bad = 0;
const say = (ok: boolean, f: string, msg = "") => {
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "BAD "} ${relative(root, f)}${msg ? `  ${msg}` : ""}`);
};
for (const f of walk(join(root, "schema"))) {
  try {
    JSON.parse(readFileSync(f, "utf8"));
    say(true, f);
  } catch (e) {
    say(false, f, String(e));
  }
}
for (const f of walk(join(root, "examples"))) {
  const bytes = readFileSync(f);
  const json = JSON.parse(bytes.toString("utf8"));
  if (typeof json.file === "string") {
    const r = validateRegisterFile(json);
    say(r.ok, f, r.ok ? "" : r.problems.map((p) => p.message).join("; "));
    if (json.file === "index")
      for (const line of json.entries ?? [])
        if (line.path) {
          const entry = join(f, "..", line.path);
          const ok = sha256Hex(new Uint8Array(readFileSync(entry))) === line.sha256;
          say(ok, entry, ok ? "sha256 matches index" : "sha256 does not match the index");
        }
  } else {
    const r = readProfile(new Uint8Array(bytes));
    say(r.ok, f, r.ok ? "" : r.problems.map((p) => `${p.rule} ${p.message}`).join("; "));
  }
}
if (bad) {
  console.error(`${bad} problem${bad > 1 ? "s" : ""}.`);
  process.exit(1);
}
