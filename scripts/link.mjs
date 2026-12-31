#!/usr/bin/env node
// Build a manifoldcad.org URL that loads a script and runs it on page load.
//
// The hash is:  v=<major>&  then URI-encoded  NAME + '<code>' + SOURCE
// (documented in the editor's README.md, "Links to models").
// v picks the editor runtime. Without it the script runs on v3, so we always
// write the major version of the manifold-cad that validate.mjs builds with.
// The editor saves the script to localStorage and runs it on load.
//
// Usage: node link.mjs <name> <file> [--base URL]
import {readFileSync, realpathSync} from 'node:fs';

const CODE_START = '<code>';
const DEFAULT_BASE = 'https://manifoldcad.org/';

function installedMajor() {
  const pkg = new URL('../node_modules/manifold-cad/package.json', import.meta.url);
  try {
    return JSON.parse(readFileSync(pkg, 'utf8')).version.split('.')[0];
  } catch {
    throw new Error('manifold-cad is not installed; run "npm install" first');
  }
}

export function buildLink(name, source, base = DEFAULT_BASE, version = installedMajor()) {
  if (name.includes(CODE_START)) {
    throw new Error(`name contains the ${CODE_START} separator`);
  }
  if (source.includes(CODE_START)) {
    // indexOf() finds the FIRST occurrence, so the editor would split here
    // instead of at our separator and silently load the wrong thing.
    throw new Error(
        `source contains the literal ${CODE_START} separator; ` +
        'the editor would split the fragment at the wrong place');
  }
  const url = new URL(base);
  url.hash = `#v=${version}&` + encodeURIComponent(name + CODE_START + source);

  // Verify the round-trip the same way editor.js reads it back.
  const versioned = /^v=([^&]*)&(.*)$/s.exec(url.hash.substring(1));
  const fragment = decodeURIComponent(versioned?.[2] ?? '');
  const idx = fragment.indexOf(CODE_START);
  if (versioned?.[1] !== version || idx === -1 || fragment.substring(0, idx) !== name ||
      fragment.substring(idx + CODE_START.length) !== source) {
    throw new Error('link round-trip mismatch; refusing to emit a broken URL');
  }
  return url.toString();
}

// realpath, so this also runs when the skill is installed as a symlink.
if (process.argv[1] && import.meta.filename === realpathSync(process.argv[1])) {
  const args = process.argv.slice(2);
  const baseIdx = args.indexOf('--base');
  let base = DEFAULT_BASE;
  if (baseIdx !== -1) {
    base = args[baseIdx + 1];
    args.splice(baseIdx, 2);
  }
  const [name, file] = args;
  if (!name || !file) {
    console.error('usage: node link.mjs <name> <file> [--base URL]');
    process.exit(2);
  }
  try {
    console.log(buildLink(name, readFileSync(file, 'utf8'), base));
  } catch (err) {
    console.error(`link.mjs: ${err.message}`);
    process.exit(1);
  }
}
