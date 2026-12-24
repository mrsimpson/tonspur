#!/usr/bin/env node
// Copies the web files to the output directory and gives every release its own URLs:
//
//   node scripts/version-web.mjs web /out
//
// The stylesheet, the entry module and the modules it imports get ?v=<hash of all web files>, so a
// browser or CDN that still holds an older file can never combine it with a newer index.html
// (Cloudflare sets a 4-hour browser cache on .js and .css; Safari broke after an update, 2026-12-21).
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

const [source, target] = process.argv.slice(2);
if (!source || !target) {
  console.error('usage: version-web.mjs <web-dir> <out-dir>');
  process.exit(2);
}

const names = readdirSync(source).sort();
const files = new Map(names.map((name) => [name, readFileSync(path.join(source, name))]));

const hash = createHash('sha256');
for (const [name, content] of files) hash.update(`${name}\0${content.length}\0`).update(content);
const version = hash.digest('hex').slice(0, 12);

mkdirSync(target, { recursive: true });
for (const [name, content] of files) {
  let out = content;
  if (name === 'index.html') {
    out = content.toString('utf8').replace(/(src|href)="\/([\w.-]+\.(?:js|css))"/g, `$1="/$2?v=${version}"`);
  } else if (name.endsWith('.js')) {
    out = content.toString('utf8').replace(/(from\s+['"]\.\/[\w.-]+\.js)(['"])/g, `$1?v=${version}$2`);
  }
  writeFileSync(path.join(target, name), out);
}
console.log(`web files written to ${target}, version ${version}`);
