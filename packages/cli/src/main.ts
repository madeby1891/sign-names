#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
import { run } from "./run.js";

process.exitCode = await run(process.argv.slice(2));
