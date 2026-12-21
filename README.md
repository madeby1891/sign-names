# Sign Names

**Sign Names: an open standard, by Anthony Mowl.** https://avatarwhosigns.com/build/sign-names/

A sign name belongs to one person. No amount of training data can teach every app everyone's sign name.
So the owner keeps their own sign names in a small JSON profile they control: their own names, and the signs they use for people, places, organizations, products and words.
Any app that signs or reads sign language can use it, only with their yes, and only the records they share.
This repository holds the standard as Markdown, its schemas and examples, reference code with no dependencies, a command-line tool, and My Sign Names, a web profile that keeps everything on the owner's device.
It is free to use and build on, with no fee and no key.

**Try the web profile:** https://madeby1891.github.io/sign-names/ (My Sign Names: everything stays on your device.)

## The ten rules, in brief

1. **Spell by default.** A name with no record is fingerspelled. An app never makes up a sign.
2. **The owner's record wins** over any app, list or vote.
3. **Ask before reading.** An app gets only the records the owner shares with it, and deletes them when the yes is taken back.
4. **Local first.** A profile lives on the owner's device. No registry is needed.
5. **No training.** A record is not training data unless that record says so.
6. **Home signs and old names stay where the owner puts them.** A retired sign name is never signed again.
7. **Introductions spell first:** MY NAME A-N-T-H-O-N-Y, A-A.
8. **Regions are records too.** An app shows every regional sign and names none the winner.
9. **Several names, each in its place.** No name is carried from one circle into another.
10. **A public record, by choice.** Listing is its own yes, and it can be taken back.

The full text, with every MUST: [spec/SPEC.md](spec/SPEC.md). The canonical copy is the page.

## Quickstart (60 seconds)

Needs Node 20 or later.

```sh
npm install && npm run build

# Check a file against the standard
node packages/cli/dist/main.js validate examples/example-contexts.json

# How would an app sign "Tobias" at work, to someone he picked?
node packages/cli/dist/main.js choose --name Tobias --person examples/example-contexts.json \
  --viewer community --setting work

# The web profile, at http://127.0.0.1:5178/
npm run app
```

`choose` prints the result and the rule behind each step:

```
SIGN  "toby-work" (Tobias) from person, kept by Tobias Wren
      spell first: T-O-B-I-A-S, then the sign
      the sign, in the owner's words: The letters T and W, tapped on the shoulder.
Why:
  §6.8    In the person's own profile, "toby-home" is left out: it is shared with family only, and this viewer is not placed there.
  §15.3   In the person's own profile, "toby-school" is left out: it is used only in school, friends.
  §6.5    In the person's own profile, "toby-lsf" is left out: it is in another sign language (fsl).
  §6.2    1 record fit in the person's own profile. The signer stops here.
  §6.7    Spell Tobias first, then give the sign name.
```

In code:

```js
import { readProfile, choose } from "@sign-names/core";

const r = readProfile(bytes);           // size, UTF-8, JSON, keys used twice, version, schema
if (r.ok) {
  const c = choose({ name: "Tobias", setting: "work", viewer: "community" }, { person: { profile: r.profile } });
  // c.action is "sign", "spell" or "ask"; c.trace says why
}
```

## What is in this repository

| Path | What it is |
| --- | --- |
| `spec/SPEC.md` | The standard, generated from the page by `tools/html-to-spec.mjs`. A test checks it keeps every word. |
| `schema/` | `schema.json` (0.4, reads 0.3 and 0.2), `schema-0.2.json`, `register.schema.json`, as published. |
| `examples/` | Every example from the page, and a made-up public register, as published. |
| `packages/core` | `@sign-names/core`: `validate`, `readProfile`, `choose`, `exportFor`, motion checks, Ed25519 file signatures, an on-device recognizer. TypeScript, ESM, no runtime dependencies, browsers and Node 20+. |
| `packages/cli` | `sign-names validate`, `choose`, `export`, `keygen`, `sign`, `verify`. |
| `app/` | My Sign Names: start a profile, add your names, people, places and things, show your sign to the camera, save and open files, sign them, and see how an app would sign any name. Plain HTML, CSS and ES modules. No inline script. |
| `docs/` | [implementing.md](docs/implementing.md) (a guide by role, with the conformance checklist), [tracks.md](docs/tracks.md), [roadmap.md](docs/roadmap.md) (open questions, including ones found while writing this code). |

Scripts: `npm run build`, `npm test`, `npm run typecheck`, `npm run app`, `npm run validate-files`.

## Status

Draft 0.4, December 2026. While the first number is 0, any draft may change the format. The page is canonical. Versions of the standard are tagged here as `spec-vX.Y`. See [GOVERNANCE.md](GOVERNANCE.md): Anthony Mowl has the final say on the standard and on this repository.

What this repository does not include: a writer for the motion format (https://avatarwhosigns.com/build/motion/), a register, or any server. `x-tracks` is an extension of this tool, not part of the standard.

## How to credit

```
Sign Names: an open standard, by Anthony Mowl.
https://avatarwhosigns.com/build/sign-names/
```

An app that says it follows the standard names it and links to the page.

## Licence

- Code, schemas and examples: Apache License 2.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)).
- The text of the standard in `spec/`: CC BY 4.0 ([spec/LICENSE.md](spec/LICENSE.md)).
- The licences cover the standard and this code, never anyone's profile. A profile belongs to its owner under the data terms: https://avatarwhosigns.com/build/sign-names/#terms

## Contact

contact@avatarwhosigns.com. Security reports: see [SECURITY.md](SECURITY.md). Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md).
