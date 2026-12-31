# manifoldcad-skill

**This is a demo. I'm not taking it any further, so the repo is archived. Feel
free to fork it.**

A Claude Code skill for writing 3D models as ManifoldCAD scripts and handing back
a manifoldcad.org link that opens and runs them.

Everything is client side. The npm registry is the CDN, your machine runs the
build check, and the shareable artifact is a URL with the script in the fragment.
Nothing to host.

## Setup

```
npm install
```

Pulls `manifold-cad`, which has the command line tool, and `manifold-3d`, which
has the wasm. Both are pinned to 4.0.0. Runs on node's built-in `WebAssembly`, so
it needs no emscripten toolchain and no manifold checkout.

To use it as a Claude Code skill, link it into your skills folder:

```
ln -s "$PWD" ~/.claude/skills/manifoldcad
```

## Use

```
node scripts/validate.mjs examples/counter-twist.mjs      # does it build
node scripts/link.mjs 'Counter-Twist' examples/counter-twist.mjs
node scripts/check-site.mjs                               # does the site match
node scripts/test.mjs                                     # suite
node scripts/doctor.mjs                                   # check the install
node scripts/fetch-examples.mjs                           # upstream examples
```

## Scope

It answers one question -- does this script build -- and emits the link. The
visual check is the browser; the user opens the link and looks at the model.

It deliberately does **not** inspect geometry. An earlier version reported
components, genus, volume, cross-sections and ray probes. That was scope creep
driven by test-agent wishlists rather than anything needed to produce a link, and
it was cut. If you need to measure something, write a throwaway script against
`manifold-3d` and run it yourself.

## How the link works

The hash is `v=<major>&`, then the URI-encoded `NAME + '<code>' + SOURCE`. The
editor saves the script to localStorage and runs it on load. `v` picks which
released runtime it runs on. Links without it run on 3.x. `link.mjs` checks the
round-trip before it prints a URL, and refuses a source containing the literal
`<code>` separator.

The format is documented upstream in the
[editor README](https://github.com/elalish/manifold/blob/master/bindings/wasm/examples/editor/README.md#links-to-models).

## Updating

The site copies each major version's runtime from npm. `check-site.mjs` compares
it byte for byte with the installed packages. If they differ, change the version
in `package.json`, run `npm install`, and run the tests.

## License

Apache-2.0. See [LICENSE](./LICENSE).
