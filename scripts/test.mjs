#!/usr/bin/env node
// Regression suite: the build gate classifies each failure, and links round-trip.
// Run: node scripts/test.mjs
import {execFile} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

import {buildLink} from './link.mjs';

const exec = promisify(execFile);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VALIDATE = resolve(ROOT, 'scripts/validate.mjs');
const IMPORT = "import {Manifold} from 'manifold-cad/manifoldCAD';\n";

const BUILDS = [
  {name: 'examples/counter-twist.mjs', ok: true},
  {name: 'examples/gltf-parts.mjs', ok: true},
  {name: 'the pre-4.0 import path still builds', ok: true,
   src: "import {Manifold} from 'manifold-3d/manifoldCAD';\nexport default Manifold.cube(1);"},
  {name: 'missing import gets a remediation hint', kind: 'RuntimeError [ReferenceError]',
   hint: /import \{Manifold\} from/,
   src: 'const x = Manifold.cube(1);\nexport default x;'},
  {name: 'syntax error carries line and lineText', kind: 'BundlerError',
   line: 2, lineText: 'const x = Manifold.cube(1;',
   src: IMPORT + 'const x = Manifold.cube(1;\nexport default x;'},
  {name: 'lineText survives a line with quotes in it', kind: 'BundlerError',
   line: 2, lineText: "import {setCircularSegments} from 'manifold-cad/manifoldCAD';",
   src: IMPORT + "import {setCircularSegments} from 'manifold-cad/manifoldCAD';\n" +
       'setCircularSegments(8);\nexport default Manifold.cube(1);'},
  {name: 'invalid parameters report the line', kind: 'RuntimeError [ManifoldError]', line: 3,
   src: IMPORT + 'const h = -1;\nexport default Manifold.cylinder(h, 3);'},
  {name: 'no default export', kind: 'Error', src: IMPORT + 'const x = Manifold.cube(1);'},
  {name: 'missing file is InputNotFound, not a CDN 404', kind: 'InputNotFound', file: 'nope.mjs'},
];

let pass = 0, fail = 0;
const report = (ok, name, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);
  ok ? pass++ : fail++;
};

async function run(file) {
  try {
    const {stdout} = await exec(process.execPath, [VALIDATE, file], {cwd: ROOT});
    return {exit: 0, data: JSON.parse(stdout)};
  } catch (err) {
    try { return {exit: err.code ?? 1, data: JSON.parse(err.stdout)}; }
    catch { return {exit: err.code ?? 1, data: null}; }
  }
}

const dir = mkdtempSync(join(tmpdir(), 'mcad-test-'));
try {
  console.log('builds:');
  // Each build is its own process, so run a few at once.
  const results = [];
  const queue = [...BUILDS.entries()];
  await Promise.all(Array.from({length: 4}, async () => {
    for (let job; (job = queue.shift());) {
      const [i, b] = job;
      let file = b.file ? join(dir, b.file) : b.name;
      if (b.src) writeFileSync(file = join(dir, `f${i}.mjs`), b.src);
      results[i] = await run(file);
    }
  }));
  for (const [i, b] of BUILDS.entries()) {
    const {exit, data} = results[i];
    const e = data?.errors?.[0];
    const ok = b.ok ? exit === 0 :
        exit === 1 && e?.kind === b.kind && (!b.hint || b.hint.test(e.hint)) &&
            (b.line === undefined || e.line === b.line) &&
            (b.lineText === undefined || e.lineText === b.lineText);
    report(ok, b.name, ok ? '' : `got ${JSON.stringify(e ?? {exit})}`);
  }

  console.log('links:');
  const src = IMPORT + 'export default Manifold.cube(1);\n';
  const {version} = JSON.parse(
      readFileSync(join(ROOT, 'node_modules/manifold-cad/package.json'), 'utf8'));
  const hash = new URL(buildLink('My Part', src)).hash;
  const prefix = `#v=${version.split('.')[0]}&`;
  report(hash.startsWith(prefix), 'names the runtime it was built with');
  report(decodeURIComponent(hash.slice(prefix.length)) === `My Part<code>${src}`,
         'name and source round-trip through the hash');
  let threw = false;
  try { buildLink('X', 'const a = 1; // <code> in the source\n'); } catch { threw = true; }
  report(threw, 'refuses a source containing the <code> separator');

  symlinkSync(ROOT, join(dir, 'skill'));
  const {stdout} = await exec(process.execPath,
      [join(dir, 'skill/scripts/link.mjs'), 'X', join(ROOT, 'examples/counter-twist.mjs')]);
  report(stdout.startsWith('https://'), 'link.mjs works through a symlinked install');
} finally {
  rmSync(dir, {recursive: true, force: true});
}

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
