#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// A tiny static server for trying My Sign Names on this computer. Serves app/
// on 127.0.0.1 only, with a Content-Security-Policy that allows no inline
// script, and allows outside requests only to the camera model hosts named in
// app/config.js. Not for production. Zero dependencies.
//
//   node tools/serve.mjs [port]

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../app/", import.meta.url));
const port = Number(process.argv[2] ?? process.env.PORT ?? 5178);
const config = (await import(pathToFileURL(join(root, "config.js")).href)).default;
const origins = [...new Set(Object.values(config.camera).filter((v) => typeof v === "string").map((u) => new URL(u).origin))];

const csp = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval' ${origins.join(" ")}`,
  `connect-src 'self' ${origins.join(" ")}`,
  "worker-src 'self' blob:",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "style-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml" };

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  const file = normalize(join(root, path.endsWith("/") ? path + "index.html" : path));
  if (!file.startsWith(root)) return void res.writeHead(403).end();
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "content-security-policy": csp,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(self), microphone=()",
      "cache-control": "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`My Sign Names: http://127.0.0.1:${port}/`));
