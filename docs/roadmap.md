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

<!-- OPEN-ITEMS -->
