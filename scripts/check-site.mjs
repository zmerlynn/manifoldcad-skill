#!/usr/bin/env node
// Does manifoldcad.org run the same code this skill builds with?
//
// The site serves each released major from runtime/v<major>/, copied from npm.
// link.mjs names that runtime in the URL. So the wasm and the worker there
// should match the installed packages byte for byte. If they do not, the site
// has moved to another release of the same major: update the pin to match.
//
// Exit 0 if identical, 1 if different, 2 if the site could not be read.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const MODULES = resolve(dirname(fileURLToPath(import.meta.url)), '../node_modules');
const SITE = process.env.MANIFOLD_SITE ?? 'https://manifoldcad.org/';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const {version} = JSON.parse(readFileSync(resolve(MODULES, 'manifold-cad/package.json'), 'utf8'));
const runtime = new URL(`runtime/v${version.split('.')[0]}/`, SITE).href;

const FILES = {
  'manifold.wasm': 'manifold-3d/manifold.wasm',
  'worker.bundled.js': 'manifold-cad/dist/worker.bundled.js',
};

const files = await Promise.all(Object.entries(FILES).map(async ([name, path]) => {
  const local = readFileSync(resolve(MODULES, path));
  try {
    const res = await fetch(runtime + name);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const site = Buffer.from(await res.arrayBuffer());
    return {name, identical: sha256(site) === sha256(local),
            localBytes: local.length, siteBytes: site.length};
  } catch (e) {
    return {name, identical: null, fetchError: e.message};
  }
}));

const unknown = files.some(f => f.identical === null);
const identical = files.every(f => f.identical);
console.log(JSON.stringify({version, runtime, identical: unknown ? null : identical, files}, null, 2));
process.exit(unknown ? 2 : identical ? 0 : 1);
