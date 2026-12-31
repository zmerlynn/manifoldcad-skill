#!/usr/bin/env node
// Pull the upstream worked examples into examples/upstream/.
//
// These are the technique library -- helical sweeps, level sets, warp, recursion,
// assemblies -- and they are NOT in the npm package, only in the git repo. So
// fetch them at the tag matching the installed manifold-cad, rather than vendoring
// a copy that silently drifts.
//
// Usage: node fetch-examples.mjs [--tag v4.0.0] [--force]
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const OUT = join(ROOT, 'examples/upstream');
const REPO = 'elalish/manifold';
// Newest layout first. 4.0 has them under test/, later versions do not.
const DIRS = ['bindings/wasm/manifold-cad/examples', 'bindings/wasm/manifold-cad/test/examples'];

const args = process.argv.slice(2);
const at = (f) => { const i = args.indexOf(f); return i === -1 ? null : args[i + 1]; };

// Default to the tag matching the installed package, so the examples use API
// that actually exists in the version being built against.
let tag = at('--tag');
if (!tag) {
  const pkg = join(ROOT, 'node_modules/manifold-cad/package.json');
  if (!existsSync(pkg)) {
    console.error('fetch-examples: no manifold-cad installed and no --tag given.\n' +
                  'Run "npm install" first, or pass --tag v4.0.0.');
    process.exit(2);
  }
  tag = 'v' + JSON.parse(readFileSync(pkg, 'utf8')).version;
}

if (existsSync(OUT) && readdirSync(OUT).length && !args.includes('--force')) {
  console.log(`examples/upstream already populated (${readdirSync(OUT).length} files). ` +
              'Pass --force to refetch.');
  process.exit(0);
}

let dir;
async function listing(ref) {
  let status;
  for (dir of DIRS) {
    const url = `https://api.github.com/repos/${REPO}/contents/${dir}?ref=${ref}`;
    const res = await fetch(url, {headers: {'accept': 'application/vnd.github+json'}});
    if (res.ok) {
      return (await res.json()).filter(e => e.type === 'file' && /\.(mjs|ts)$/.test(e.name));
    }
    status = res.status;
    if (status !== 404) break;
  }
  throw new Error(`listing ${ref}: HTTP ${status}`);
}

let files;
try {
  files = await listing(tag);
} catch (err) {
  // A tag can exist on npm but not as a git tag. Fall back to the default branch
  // and say so, rather than silently fetching nothing.
  console.error(`could not list at ${tag} (${err.message}); falling back to master`);
  try {
    files = await listing('master');
    tag = 'master';
  } catch (err2) {
    console.error(`fetch-examples: ${err2.message}`);
    process.exit(1);
  }
}

mkdirSync(OUT, {recursive: true});
let written = 0;
for (const f of files) {
  const res = await fetch(f.download_url);
  if (!res.ok) { console.error(`  skip ${f.name}: HTTP ${res.status}`); continue; }
  writeFileSync(join(OUT, f.name), await res.text());
  written++;
}
writeFileSync(join(OUT, 'SOURCE.txt'),
              `Fetched from ${REPO} ${dir} at ${tag}\n` +
              `These are upstream manifold examples, Apache-2.0. Not edited.\n`);
console.log(`fetched ${written} examples at ${tag} -> ${OUT}`);
