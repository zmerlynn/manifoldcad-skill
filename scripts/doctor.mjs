#!/usr/bin/env node
// Verify the install.
//
// Every check prints what to run if it fails. Exit 0 if the skill can work,
// 1 if something required is missing.
//
// Usage: node doctor.mjs [--json]
import {execFile} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const exec = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

const checks = [];
const add = (name, ok, detail, fix = null, required = true) =>
    checks.push({name, ok, detail, fix, required});

// --- node ------------------------------------------------------------------
const [major, minor] = process.versions.node.split('.').map(Number);
add('node version', major > 20 || (major === 20 && minor >= 11), `v${process.versions.node}`,
    'Node 20.11+ is required: the scripts use import.meta.filename.');
add('WebAssembly available', typeof WebAssembly === 'object',
    typeof WebAssembly, 'A node build without WebAssembly cannot run manifold.');

// --- the packages ----------------------------------------------------------
// manifold-cad has the CLI and evaluator. It depends on manifold-3d, the wasm.
const CAD = join(ROOT, 'node_modules/manifold-cad');
const LIB = join(ROOT, 'node_modules/manifold-3d');
const REINSTALL = `Run: cd ${ROOT} && npm install`;
const versionOf = (dir) => {
  try { return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version; }
  catch { return null; }
};
const version = versionOf(CAD);
const libVersion = versionOf(LIB);
add('manifold-cad present', !!version, version ? `v${version}` : `missing at ${CAD}`, REINSTALL);
add('manifold-3d present', !!libVersion, libVersion ? `v${libVersion}` : `missing at ${LIB}`, REINSTALL);

const CLI = join(CAD, 'bin/manifold-cad');
add('build CLI', existsSync(CLI), CLI, REINSTALL);

const WASM = join(LIB, 'manifold.wasm');
add('wasm binary', existsSync(WASM),
    existsSync(WASM) ? `${(readFileSync(WASM).length / 1024).toFixed(0)} KB` : 'missing',
    REINSTALL);

// --- reference material the skill navigates to -----------------------------
const refs = {
  'manifold-encapsulated-types.d.ts': join(LIB, 'manifold-encapsulated-types.d.ts'),
  'manifold-global-types.d.ts': join(LIB, 'manifold-global-types.d.ts'),
  'manifoldCAD.d.ts (editor surface)': join(CAD, 'dist/manifoldCAD.d.ts'),
  'manifoldCADGlobals.d.ts': join(CAD, 'dist/manifoldCADGlobals.d.ts'),
};
for (const [label, p] of Object.entries(refs)) {
  const ok = existsSync(p);
  add(`ref: ${label}`, ok,
      ok ? `${readFileSync(p, 'utf8').split('\n').length} lines` : 'missing',
      'The API reference lives in these files; without them the skill has ' +
          'nothing authoritative to point at.',
      false);
}

// --- worked examples: the technique library -------------------------------
const localExamples = join(ROOT, 'examples/upstream');
const exDir = existsSync(localExamples) ? localExamples : null;
const exCount = exDir ?
    readdirSync(exDir).filter(f => /\.(mjs|ts)$/.test(f)).length : 0;
add('upstream examples', exCount > 0,
    exDir ? `${exCount} in ${exDir}` : 'not present',
    'Fetch them: node scripts/fetch-examples.mjs   (they are not in the npm package)',
    false);

// --- the real check: does an end-to-end build actually work? ---------------
let built = false, buildDetail = 'skipped (CLI or wasm missing)';
if (existsSync(CLI) && existsSync(WASM)) {
  const dir = mkdtempSync(join(tmpdir(), 'mcad-doctor-'));
  try {
    const model = join(dir, 'm.mjs');
    writeFileSync(model,
        "import {Manifold} from 'manifold-cad/manifoldCAD';\n" +
        'export default Manifold.cube([10, 10, 10], true);\n');
    const out = join(dir, 'm.glb');
    const t0 = process.hrtime.bigint();
    await exec(process.execPath, [CLI, model, out], {timeout: 120_000, maxBuffer: 16 << 20});
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const bytes = readFileSync(out).length;
    built = bytes > 0;
    buildDetail = `built a cube in ${ms.toFixed(0)}ms, ${bytes} byte GLB`;
  } catch (err) {
    buildDetail = (err.stderr ?? err.message ?? '').split('\n').slice(0, 2).join(' ').trim();
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}
add('end-to-end build', built, buildDetail,
    'This is the check that matters: wasm instantiates and the evaluator runs. ' +
        'If the pieces above are present and this still fails, the install is broken.');

// --- report ----------------------------------------------------------------
const requiredFailed = checks.filter(c => c.required && !c.ok);
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({version, ok: requiredFailed.length === 0, checks}, null, 2));
} else {
  for (const c of checks) {
    console.log(`${c.ok ? ' ok ' : 'FAIL'}  ${c.name.padEnd(34)} ${c.detail}`);
    if (!c.ok && c.fix) console.log(`      -> ${c.fix}`);
  }
  console.log(requiredFailed.length === 0 ?
      '\nReady.' :
      `\n${requiredFailed.length} required check(s) failed.`);
}
process.exit(requiredFailed.length === 0 ? 0 : 1);
