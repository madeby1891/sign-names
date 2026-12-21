# Implementing Sign Names

A guide for developers. The standard is the page at https://avatarwhosigns.com/build/sign-names/ (copy in [spec/SPEC.md](../spec/SPEC.md)). Where this guide and the standard differ, the standard wins. Section numbers below are the standard's.

## Install

`@sign-names/core` has no dependencies and runs in browsers and in Node 20 or later.

```js
import { readProfile, validate, choose, exportFor, checkMotion, signBytes, verifyBytes, decideCopy } from "@sign-names/core";
```

Until it is published, build it from this repository (`npm install && npm run build`) and import `packages/core/dist/index.js`.

## Roles

An app names the roles it plays when it says it follows the standard (section 14). Most apps play more than one.

| Role | What it does | Core functions |
| --- | --- | --- |
| Signer | Signs names to a viewer | `readProfile`, `choose`, `checkMotion` |
| Recognizer | Reads signing from a camera and knows a sign name | `readProfile`, `trackOf`, `matches` (see [tracks.md](tracks.md)) |
| Writer | Makes and edits profiles | `validate`, `versionFor`, `exportFor`, `profileText`, `generateKeys`, `signBytes` |
| List publisher | Publishes a regional list | `validate` (with `profile: "regional"`) |
| Register operator | Runs a public register | `validate` for entries, `validateRegisterFile`, `sha256Hex` for the index |

## Reading a file

Always read bytes with `readProfile`. It applies the size limit (8 MiB, section 1.3), skips a byte order mark (1.1), refuses bytes that are not UTF-8, refuses a key used twice in one object (13.2, 13.3), refuses unknown versions (12.4), and checks the schema for the file's version (1.2, 13.2).

```js
const r = readProfile(bytes);
if (!r.ok) {
  // Use nothing from this file (13.4). Keep the last good copy. Tell the user in plain words.
  showUser(r.problems.map((p) => p.message));
} else if (r.expired) {
  // Still a good file (4.5). A signer or recognizer uses nothing from it. A writer still opens it.
}
```

## Choosing the sign

`choose(request, sources)` is section 6, with the rules of section 15. It returns one of three actions:

- `sign`: a record to sign. If `spellFirst` is true, fingerspell `letters` first (6.7, 15.10, 15.17). `others` lists the other signs from a regional list or register, for the user to see and switch (7.5).
- `spell`: fingerspell `letters`.
- `ask`: more than one sign fits and nothing in the standard settles which (6.3), or a name could mean more than one person (15.15). Ask the user, or spell.

Each result carries `trace`: every step, with the rule behind it. Show it in a debug view; it is how you find out why your app did what it did.

```js
const c = choose(
  { name: "Tobias", setting: "work", viewer: "community" },
  {
    person: { profile: tobiasOwnProfile, trust: "in-hand" }, // 6.2.1, 3.4
    user: { profile: myProfile },                            // 6.2.2
    lists: [{ profile: pickedList, fetched: "2026-12-20" }], // 6.2.4, 4.5
    registers: [{ profile: entry }],                         // 6.2.3, 6.2.5
  },
);
```

What the request means:

- `viewer`: the groups the owner placed this viewer in (`family`, `community`). Leave it out when the app cannot place the viewer. It is then a member of the public (4.3).
- `setting`: from the owner, never inferred (15.5). Leave it out when not known (15.10).
- `circle`: the circle the owner placed this audience in, in the owner's words (15.13).
- `mixed`: the audience is mixed, or the app is not sure (15.13, 15.15).
- `ambiguous`: the people here know more than one person who could carry this name (15.15).
- `introduction`: the user introduces themself (15.16, 15.17). The user's profile is then the person's own.
- `viewerKnowsSign`: this viewer has seen the sign name before (6.7).

`choose` never fetches, never stores, and never counts how common a sign is (6.3). The caller keeps the 7 and 30 day fetch rules (4.5) by passing `fetched`.

## Writing a file

- Make records with the owner's own words. Never fill in a description (8.4). Never make up a sign (rule 1).
- A record about another person starts private. It is public only with `subjectConsent`, `publicFigure`, or `historical` with sources (3.2). The schema refuses the rest.
- Retired records are private (6.9). When a name changes, keep the old record and add a new one (15.8).
- Write the lowest version that fits: `versionFor(profile)` (12.2).
- Keep `x-` fields you do not know (12.5) and keep `terms` (5.4).
- Save the whole profile, and a copy with only some share levels: `exportFor(profile, ["public"])` (11.2).
- Offer signing without making the owner handle keys (11.8): `generateKeys()` makes a key that can sign and can never be read out.

```js
p.owner.key = keys.publicKey;
const text = profileText(p);                                  // no byte order mark (1.1)
const sig = await signBytes(new TextEncoder().encode(text), keys.pair.privateKey);
// save text as sign-names.json and sig as sign-names.json.sig
```

When a later copy arrives, check it before it replaces the one you hold (11.9):

```js
const state = await signatureState(bytes, next, sigText);     // good, bad, missing, unsigned
const d = decideCopy(held.owner.key, { key: next.owner.key, state });
if (!d.replace) askUser(d.message);                           // keep the old copy until they agree
```

## Motion

`checkMotion(motion, fileBytes?)` checks `bytes` and `sha256` over the exact bytes (10.5, 10.6) and the 512 KiB limit (10.7). For `href`, pass the bytes you already have: core never fetches. `motionFromBytes(bytes)` makes a `motion` object without touching the bytes (10.8). `hasFaceData(file)` tells whether a motion file holds face data (10.11).

Core does not run the motion format's own checks (10.10), and this repository has no motion writer.

## The conformance short list (section 14)

Copy this into your app's review. An app says "Follows Sign Names 0.4" only when it keeps every item for its roles.

### Every app

- [ ] It spells any name it has no record for, and never makes up a sign.
- [ ] It reads a profile only after a plain yes from the owner, and gets only the records that yes covers.
- [ ] It checks every file against the schema and uses nothing from a bad one.
- [ ] It puts a person's own record above every other source.
- [ ] It never signs or shows a retired record, and never shows a family sign or a homesign outside the people it is shared with.
- [ ] It spells a person's name before the first use of their sign name.
- [ ] It does not train on records and does not pass them on.
- [ ] It stops at once when the owner takes back their yes, and deletes every copy within 30 days.
- [ ] It does not use a fetched copy older than 30 days.
- [ ] It checks the size and the hash of a motion file before using it, and passes the file along byte for byte.
- [ ] It matches signs on the user's own device, and never uses records to work out who someone is.
- [ ] It shows every regional sign it has for a name, and calls none of them the correct one.
- [ ] It lets the owner save their whole profile as a file and leave.
- [ ] It publishes what it does with records and how to ask for deletion.
- [ ] It lets a person keep several sign names, uses the one set for the setting, and never shows a name from one circle to another.
- [ ] With a viewer it knows nothing about, it spells first and uses only a name the owner made public.
- [ ] It never infers, logs, sells or profiles from which sign name someone uses or recognizes, never builds a map of who knows whom from it, never targets ads with it, and never says which circle a name belongs to, unless the owner said yes to that one use.

### Register operators

- [ ] It lists a living person only by that person's own yes, given for the listing itself, unless the person is a public figure within the limits of section 16.
- [ ] It says in public who decides what is listed, and most of them are Deaf signers of the languages it covers.
- [ ] Every sign of a public figure or a person who has died has its accounts and sources beside it.
- [ ] It shows accounts that disagree side by side, and puts a living person's own record first.
- [ ] It takes a living person's entry down within 7 days of their asking and leaves nothing of it behind.
- [ ] It sells nothing, shows no ads against entries, and does not allow training unless an entry says so.
- [ ] Everything is plain files anyone can copy, with an index, a log of changes, and a copy placed in an archive.

The items in this list are quoted from section 14 of the standard. The standard's full text holds every MUST behind them.

## What core does not do

- It does not fetch, so the https, redirect, cookie and size rules for fetching (11.7) are the caller's.
- It does not keep consent records or delete copies on time (4.4): that is the app's storage.
- It cannot tell two people with the same written name apart when it holds only notes about them: the format has no field that names which person a record about someone else is for. Pass only the profiles that belong to this conversation. See the roadmap.
