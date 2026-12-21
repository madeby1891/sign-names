# Roadmap

Sign Names: an open standard, by Anthony Mowl. Anthony Mowl decides what is built and when (see GOVERNANCE.md).

## Open in draft 0.4

These come from "What comes next" on the page: https://avatarwhosigns.com/build/sign-names/

- The 25 year rule and the other limits in section 16. They need review by Deaf historians and by a lawyer.
- Registering the well-known address `/.well-known/sign-names.json` with IANA under RFC 8615.
- A legal review of the data terms before 1.0.
- A version number for the motion format (`formatVersion`).
- A way to describe a sign in parts (handshape, place, movement) that a program can read. It is for owners who want more than plain words and less than a motion file.

## This repository

- A motion writer. This repository has none. The standard's motion format is at https://avatarwhosigns.com/build/motion/
- `x-tracks`: a record-level extension of this tool, described in docs/tracks.md. It is proposed for a later draft of the standard.
- Conformance test fixtures that other implementations can run.

## Questions found while building the reference code

Each of these is marked `// OPEN:` in `packages/core/src/choose.ts` or `signature.ts`. Where the standard is silent, the code takes the more careful path: it spells, or it asks.

1. **Case in names (section 12.8).** "Ignore the difference between capital and small letters" does not name a case mapping. The code uses NFC, then lower case. Names that differ only under full case folding (such as ß and ss) do not match.
2. **Which letters when an alias matched (section 6.4).** Asked for "Toby", a record named Tobias spells T-O-B-I-A-S, because 6.4 says "the written name". The page's example says old friends use "a quick spelled T-O-B-Y". No field ties a spelling to an alias.
3. **Comparing circles (section 15.13).** The standard does not say how an app compares the audience's circle with a record's `circle`, which are the owner's own words. The code compares them exactly, after NFC.
4. **`selfUse: false` without `circleOnly` (section 15.16).** Such a name "is used only when others in its circle name the owner". The code asks for the same circle as 15.13.
5. **Two defaults for one setting (section 15.6).** At most one SHOULD list a setting. The code keeps only those that do and goes on to `preferred`, then region, then file order or a question.
6. **Several regional lists (sections 6.2.4 and 7.5).** The code reads the lists a user picked as one place and lets 6.3 choose among them. The order the user picked them in orders the choices shown, but does not itself break a tie. The same reading is used for register entries (6.2.5).
7. **When the person's own record does not fit (sections 3.3 and 6.2).** If a person's own profile has the name but none of its records fit this viewer or setting, may the user's own note, a list or a register fill in? The code says no and spells.
8. **Share levels and viewers (section 4).** The levels are not said to nest. The code treats a viewer as the groups the owner placed them in: a family-only viewer does not see `community` records.
9. **Records about other people have no person id (sections 6.6, 15.14).** Two notes about two different people with the same written name cannot be told apart. The caller must pass only the profiles for this conversation.
10. **"A viewer who may not know it" (section 6.7).** An app cannot know this. The code spells first unless the caller says the viewer has seen the sign before.
11. **A name that could mean more than one person, with no profile in hand (section 15.15).** Spelling it would still use it, so the code asks the user who is meant.
12. **Signatures (section 11.9).** The rule names a different key, no key, or a bad signature. It does not name a key with no `.sig` beside it, or a bad signature on the first copy an app sees. The code warns in both cases.
13. **Licence of the schema and examples.** Earlier drafts of the page proposed CC0 1.0 for them. They are now under Apache-2.0, which keeps the credit line and adds a patent licence. The author may loosen this to CC0 later; it cannot be tightened once given.
14. **Version of register files.** `register.schema.json` accepts only version 0.3 for `register.json`, `index.json` and `log.json`, while entries may say 0.3 or 0.4. If a 0.4 register is meant to exist, the schema needs to say so.
15. **The page's circle example and its file.** The excerpt under "A name only close friends use" differs from `example-circles.json`: the file adds `contexts` to Anthony and `origin` and `givenBy` to Mowl. Both are good files; the page could say the excerpt is shortened.
