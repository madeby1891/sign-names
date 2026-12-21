# Contributing

Sign Names: an open standard, by Anthony Mowl. Anthony Mowl has the final say on everything here (see GOVERNANCE.md). Discussion is open and welcome.

## Change to the standard

1. Open an issue with the "Change to the standard" template first.
2. Say which section and which rule it changes.
3. Say who it affects: signers, app builders, register operators.
4. If it touches language or culture, say so. Deaf signers' review is asked for on those changes.
5. Wait for a decision. Decisions are recorded in the issue.

Do not open a pull request that edits `spec/SPEC.md`, `schema/` or `examples/` by hand. They follow the published page at https://avatarwhosigns.com/build/sign-names/. If a change is accepted, it lands on the page first and these files are regenerated or copied from it.

## Change to code

Code is packages/, app/, tools/ and docs/. Send a pull request.

Before you send it, these must pass:

```
npm install
npm run typecheck
npm test
npm run build
```

Rules for code:

- New behaviour needs a test.
- `@sign-names/core` keeps zero runtime dependencies.
- Every rule a function enforces cites its section in a comment, like `// §6.3`.
- The app sends no data off the device.

## Licensing of contributions

A contribution is licensed under the repository's licences: Apache-2.0 for code, schemas and examples, and CC BY 4.0 for the spec text.

## Developer Certificate of Origin

Every commit must carry a sign-off line:

```
Signed-off-by: Your Name <address>
```

Add it with `git commit -s`. It means you certify the Developer Certificate of Origin 1.1: https://developercertificate.org/

## Privacy in issues

Never paste a real person's profile or sign name into an issue without their yes. Use made-up people as the examples in this repository do.

## Security

Do not report security problems in a public issue. See SECURITY.md.
