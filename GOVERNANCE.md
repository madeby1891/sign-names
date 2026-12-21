# Governance

Sign Names: an open standard, by Anthony Mowl.

## Who decides

Anthony Mowl is the sole author. He has the final say on everything in this repository and on the standard. That covers:

- what is merged,
- what a version contains,
- when a version is published,
- who may claim the name "Sign Names".

## How proposals work

Proposals come as issues and pull requests. Discussion is open to everyone. Decisions are his, and he records each one in the issue.

Anything that touches language or culture gets priority review by Deaf signers. A change in this area waits for that review.

## Versions

Only Anthony Mowl publishes a version. A version is a signed git tag named `spec-vX.Y`, for example `spec-v0.4`.

Only text published at https://avatarwhosigns.com/build/sign-names/ and tagged here is the standard. Drafts, branches and open pull requests are not the standard.

Code versions (packages/, app/, tools/) can change between spec versions. They are listed in CHANGELOG.md.

## The name

A fork may build anything. A fork must not call a changed format "Sign Names", and must not claim to follow it. Section 14 of the spec says how an app may say it follows the standard. A changed format must use another name.

## How the page and the repository stay in step

- The page at https://avatarwhosigns.com/build/sign-names/ is canonical.
- `spec/source/sign-names.html` is the page's source, copied byte for byte.
- `node tools/html-to-spec.mjs spec/source/sign-names.html` regenerates `spec/SPEC.md` from it.
- A change to the standard lands on the page first.
- Then the page source is copied in and `spec/SPEC.md` is regenerated, in the same pull request that tags the version. CI fails if `spec/SPEC.md` is not what the tool makes, or drops a word of the page.
- `schema/` and `examples/` are copied byte for byte from the published files.

Nobody edits `spec/SPEC.md`, `schema/` or `examples/` by hand.

## Review

The CODEOWNERS file routes every review to `@madeby1891`. Nothing merges without his review.

## Contact

contact@avatarwhosigns.com
