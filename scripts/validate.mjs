#!/usr/bin/env node
// Does this script build? That is the whole question.
//
// Runs bin/manifold-cad, which calls the same lib/worker.js evaluate() the
// browser editor's matching runtime uses, on the script unmodified. Exit 0 if it built, 1 if not.
// On failure, manifold's own diagnostics are reshaped into something an agent
// can act on: message, remediation hint, and the line in YOUR file.
//
// It does not inspect the resulting geometry. Open the link and look at it.
//
// Usage: node validate.mjs <file> [--keep-glb PATH]
import {execFile} from 'node:child_process';
import {copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const exec = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(HERE, '../node_modules/manifold-cad/bin/manifold-cad');
const TIMEOUT_MS = Number(process.env.MANIFOLD_TIMEOUT_MS ?? 300_000);

// The CLI throws, so node prints a stack. Pull out the parts worth acting on
// and keep the raw text for anything we failed to classify.
function parseDiagnostics(stderr) {
  const text = stderr ?? '';
  const head = text.match(
      /^([A-Za-z]*Error(?:\s*\[[^\]]+\])?): ([\s\S]*?)(?:\n\s+at |\n\n|$)/m);
  if (!head) return {errors: [], raw: text.trim()};

  // worker.js attaches manifoldStack, source-mapped to the user's file.
  const frame =
      [...text.matchAll(
           /at\s+(?:\S*?)((?:[A-Za-z]:)?[^\s():]*\.(?:mjs|js|ts)):(\d+):(\d+)/g)]
          .map(m => ({file: m[1], line: Number(m[2]), col: Number(m[3])}))
          .find(f => !f.file.includes('node_modules') && !f.file.includes('/lib/'));

  // For syntax errors, take the source text from esbuild but not its line: it
  // counts a line the bundler prepends. manifoldStack corrects for that.
  // Node picks the quote for lineText by what the line contains.
  const esb = text.match(
      /location: \{[\s\S]*?lineText: (['"`])(.*?)\1,?\n/);

  // These messages separate sentence from remedy with a double space, so split
  // before collapsing whitespace.
  const raw = head[2].trim();
  const split = raw.match(/^([\s\S]*?[.:])\s{2,}([\s\S]*)$/);
  const clean = (s) => s.replace(/\s+/g, ' ').trim();

  return {
    errors: [{
      kind: head[1],
      message: clean(split ? split[1] : raw),
      hint: split ? clean(split[2]) : null,
      file: frame?.file ?? null,
      line: frame?.line ?? null,
      col: frame?.col ?? null,
      lineText: esb ? esb[2] : null,
    }],
    raw: null,
  };
}

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
if (!file) {
  console.error('usage: node validate.mjs <file> [--keep-glb PATH]');
  process.exit(2);
}
if (!existsSync(CLI)) {
  console.error(`validate.mjs: ${CLI} not found.\n` +
                `Run "npm install" in ${resolve(HERE, '..')} first.`);
  process.exit(2);
}
// Check this ourselves: the bundler treats an unresolvable path as an npm
// specifier and tries jsDelivr, so a typo'd filename comes back as a confusing
// CDN 404 instead of "file not found".
const target = resolve(file);
if (!existsSync(target)) {
  console.log(JSON.stringify({
    ok: false,
    errors: [{
      kind: 'InputNotFound',
      message: `no such file: ${target}`,
      hint: 'Pass a path to an existing .mjs/.js/.ts model file.',
      file: null, line: null, col: null, lineText: null,
    }],
  }, null, 2));
  process.exit(1);
}

const keepIdx = args.indexOf('--keep-glb');
const dir = mkdtempSync(join(tmpdir(), 'mcad-'));
const glb = join(dir, 'model.glb');
try {
  let result;
  try {
    await exec(process.execPath, [CLI, target, glb],
               {timeout: TIMEOUT_MS, maxBuffer: 16 << 20});
    if (keepIdx !== -1) copyFileSync(glb, resolve(args[keepIdx + 1]));
    result = {ok: true, errors: [], glbBytes: readFileSync(glb).length};
  } catch (err) {
    result = (err.killed || err.signal) ? {
      ok: false,
      errors: [{
        kind: 'Timeout',
        message: `evaluation exceeded ${TIMEOUT_MS}ms`,
        hint: 'Reduce circular segments, extrude divisions, or complexity.',
        file: null, line: null, col: null, lineText: null,
      }],
    } : {ok: false, ...parseDiagnostics(err.stderr)};
  }
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
} finally {
  rmSync(dir, {recursive: true, force: true});
}
