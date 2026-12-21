#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// After `tsc -p app`: copy the examples the app offers into app/dist/examples/.
import { copyFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
mkdirSync(root + "app/dist/examples", { recursive: true });
for (const f of ["example-contexts.json", "example-circles.json", "example-family.json", "example.json"])
  copyFileSync(root + "examples/" + f, root + "app/dist/examples/" + f);
console.log("app/dist is ready. Run: node tools/serve.mjs");
