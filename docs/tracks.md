# `x-tracks`: knowing a sign name on the device

`x-tracks` is an extension of this tool. It is not part of the Sign Names standard. It is proposed here for a later draft, and Anthony Mowl decides whether any draft takes it up (see [GOVERNANCE.md](../GOVERNANCE.md)).

## What it is for

A recognizer reads signing from a camera. To know one person's sign name, it needs something to compare with. The standard says that comparison happens on the user's own device, against records the user holds (section 9.1). `x-tracks` is that something: two or more short showings of the sign, kept as numbers on the record.

## The field

A record may carry:

```json
"x-tracks": { "v": 1, "takes": [ [[...65 numbers], ...], [[...65 numbers], ...] ] }
```

- `v` is 1. A reader that meets another value ignores the field.
- `takes` holds 1 to 5 showings. My Sign Names keeps 2.
- A showing is 4 to 60 instants, about 12 a second.
- An instant is 65 numbers, rounded to 3 decimals:
  - 63 numbers of handshape: the 21 hand points of MediaPipe's hand model, each as x, y, z, with the wrist at the origin and the length from the wrist to the middle knuckle (point 9) as the unit. World points are used when the model gives them.
  - 2 numbers of place: the wrist from the point between the shoulders (MediaPipe Pose points 11 and 12), in shoulder widths, times 2.2. Without shoulders, from the middle of the picture.

`readTracks(record)` and `tracksValue(takes)` in `@sign-names/core` read and write it. `trackOf(frames)` makes a showing from landmark frames. `matches(kept, shown)` checks a later showing. `agree(a, b)` checks that two showings are alike before they are kept.

## How matching works

Two showings are lined up in time (dynamic time warping), so a fast and a slow showing of one sign compare well. The distance is the mean gap along the best path. The bar for a match is set from how far apart the owner's own kept showings are, times 1.5, never tighter than 1.4 and never looser than 2.4. Nobody signs the same thing the same way twice, and some people vary more than others: one fixed bar would lock some signers out and let anything through for others. These numbers were measured on the author's own signing. They need measuring on many more signers.

This is a small recognizer for one sign name at a time, for its owner. It is not a sign language recognizer.

## Rules it keeps

Every rule about a record covers `x-tracks`, the same way section 10.9 says it covers an app's own data inside a motion file:

- It is measured from the owner's body moving. It is not training data (section 5), even when the record allows training, unless the owner says so for this use.
- It goes only where the record goes. `exportFor` keeps it on the records it keeps and drops it with the ones it drops.
- It is deleted when the record is.
- It is compared on the device. Nothing measured from signing is sent anywhere to find out whose sign it is (section 9.1).
- An `x-` field never loosens a rule of the standard (section 12.5).

## Why on the record, and not in the motion file

Section 10.9 says an app MAY keep its own data, "such as short hand tracks", inside the motion file, with an `x-` name. That is the standard's place for it, and a later version of this tool should write it there. A full `motion` object needs a file in the motion format (https://avatarwhosigns.com/build/motion/), and this repository does not include a motion writer. So the tracks sit on the record, where any app that keeps `x-` fields (section 12.5) carries them along.

A sign with `x-tracks` and no `motion` still needs its `description` (section 2.1): `x-tracks` is not the sign, only a way to know it.

## Camera and models

My Sign Names uses MediaPipe Tasks Vision (Apache-2.0, by Google): Hand Landmarker for the hand and Pose Landmarker for the shoulders. The addresses come from `app/config.js`, so a host can serve the files itself. Before the camera starts, the app lists what it downloads and from where. Camera pictures stay in the page and are not kept.
