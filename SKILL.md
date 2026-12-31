---
name: manifoldcad
description: Design 3D models as ManifoldCAD scripts and hand back a manifoldcad.org link that loads and runs the model in the browser. Use when the user wants to do 3D/CAD/parametric modeling, asks for a shape or mesh, mentions ManifoldCAD, manifoldcad.org, or manifold-3d, or wants a shareable link to a 3D model. Everything runs client side - no server, no account.
---

# ManifoldCAD

Write a script, check it builds, hand over the link. Never send a link you have
not built.

## Loop

1. Write the model to a `.mjs` file (see Contract).
2. `node scripts/validate.mjs <file>` -> exit 0 built, 1 failed.
3. On failure use `errors[0].message` / `.hint` / `.line` / `.lineText`.
4. `node scripts/link.mjs '<Name>' <file>` -> the URL. Give it to the user.

Run from this skill's directory. First use needs `npm install` (~2s); validate
says so plainly if you forget.

The user looks at the model in the browser. That is the visual check, and it is
better than any number this skill could print. Do not add geometry inspection
here - if you need to measure something for your own reasoning, write a throwaway
script and run it yourself.

```
scripts/validate.mjs    does it build
scripts/link.mjs        build the manifoldcad.org URL
scripts/check-site.mjs  does the live site run the same build
scripts/doctor.mjs      check the install, if something looks broken
scripts/fetch-examples.mjs  download the upstream examples
scripts/test.mjs        regression suite for this skill
examples/               counter-twist.mjs (Manifold), gltf-parts.mjs (GLTFNode)
```

For the API, read `node_modules/manifold-cad/dist/manifoldCAD.d.ts`. For
technique (sweeps, level sets, warp, gears), run `fetch-examples.mjs` and read
`examples/upstream/`. `import-model.ts` and `import-manifold.ts` there do not
build, because the models they load are not downloaded.

## Contract

```js
import {Manifold} from 'manifold-cad/manifoldCAD';
const {cube, sphere} = Manifold;

const result = cube([100, 100, 100], true).subtract(sphere(60, 100));
export default result;   // required
```

- Default export must be a `Manifold`, a `GLTFNode`, an array of either, or a
  function returning one of those.
- Import what you use: `Manifold`, `CrossSection`, `GLTFNode`, `getGLTFNodes`,
  `importModel`, `importManifold`.
- Use `GLTFNode` for disjoint parts instead of unioning, and for materials. Name
  them, and `export default getGLTFNodes();`.
- Z is up, units are mm.

The old `manifold-3d/manifoldCAD` import path still works. Any other bare import is fetched from jsDelivr at
build time, and the browser editor does the same. `gl-matrix` works, but prefer
plain math for a model meant to travel as a link.

## Build failures

`validate.mjs` runs `bin/manifold-cad`, which calls the same `worker.js
evaluate()` the browser editor uses, on the script unmodified. So a pass here
means it will run there.

A pass does not mean there is a model. An empty result builds without an error.
If `glbBytes` is only a few hundred, the model is empty.

| Error | Fix |
|---|---|
| `X is not defined` | add the import; `hint` names the exact line to add |
| `No output as no model was exported` | add `export default result;` |
| `GLTF Nodes were created, but not exported` | `export default getGLTFNodes();` |
| `RuntimeError [ManifoldError]` | bad parameters, such as a negative height; use `line` |
| `RuntimeError [TypeError]`: `X is not a function` | probably a 3.x name; see Older scripts |
| `BundlerError` | syntax, or an import that does not exist; use `line` and `lineText` |
| `Timeout` | lower circular segments or extrude divisions |
| `InputNotFound` | wrong path (checked before the bundler mistakes it for an npm package) |

## Authoring traps

These give a wrong model without any error, so the build check does not catch
them. All were tested on 4.0.0.

- **`revolve` maps the cross-section's Y to Z**, so profiles are `[r, z]` pairs.
  Only the positive-X side is used.
- **Insetting a profile that stops at the axis drills a hole.** `offset()` with a
  negative delta also pulls the edge away from the axis, so the revolved part has
  a hidden bore. Mirror the profile across the axis first, then offset.
- **`Manifold.rotate([x, y, z])` is in degrees, applied X, then Y, then Z, about
  the fixed axes.** A 30x6x2 box under `rotate([90,0,90])` measures 2x30x6.
- **`CrossSection` contours must wind the right way.** Outlines go
  counter-clockwise and holes go clockwise. A clockwise outline gives an empty
  section. A counter-clockwise hole is filled in. If you do not control the
  winding, use `CrossSection.evenOdd(contours)`.
- **Empty results are not errors.** Extruding an empty section, revolving a
  profile that is all at negative X, or intersecting parts that do not touch all
  give an empty model.
- **`extrude`'s `nDivisions` defaults to 0, which breaks twists.** A square
  twisted 180 degrees with no divisions loses two thirds of its volume. At 10
  divisions the volume is 8% off, at 60 it is 2% off. Use at least one division
  per 3 degrees of twist.
- **Circles are coarse by default.** The default is at most 36 segments, and
  fewer for small radii: 12 at radius 2. Pass a count, or
  `{minAngle, minEdgeLength}`.
- **A partial `revolve` counts segments per full circle.** `revolve(30, 90)` makes
  8 divisions, not 30.
- **`calculateNormals(0)` makes every edge sharp**, so `smoothByNormals()` then
  does nothing. Use `calculateNormals()`.
- **`Manifold.cylinder(h, rLow, rHigh, ...)` is also the cone constructor.** The
  third argument is the top radius, not the segment count.

Cutting tools no longer need to overshoot the face they cut. On 3.5.3, more than
half of randomly rotated flush cuts left stray geometry. On 4.0.0, none of
8,000 did.

### Older scripts

JS ignores extra arguments, so some 3.x calls run and give a different result.
Look for these when you update a script:

| 3.x | 4.0 |
|---|---|
| `new CrossSection(p, 'EvenOdd')` (silent: the rule is ignored) | `CrossSection.evenOdd(p)` |
| `calculateNormals(0, angle)` (silent: every edge is sharp) | `calculateNormals(angle)` |
| `CrossSection.ofPolygons(p)`, `Manifold.ofMesh(m)` | `new CrossSection(p)`, `new Manifold(m)` |
| `smoothOut(angle)` | `calculateNormals(angle).smoothByNormals()` |
| `setCircularSegments(n)` and the other globals | pass `n` to each call |

The full list is in the
[migration guide](https://github.com/elalish/manifold/blob/master/docs/migrating.md).

## Links

`scripts/link.mjs` emits `https://manifoldcad.org/#v=4&<Name><code><source>`,
with everything after the `&` URI-encoded. The editor splits it on the literal
`<code>`, saves the script under `<Name>`, and runs it, so the model renders on
load.

- `v=4` picks the editor's 4.x runtime. It comes from the installed
  `manifold-cad`. **A link without `v=` runs on 3.x**, so do not write links by
  hand.
- Encoding inflates ~1.6x. Keep scripts under a few tens of KB.
- A script containing the literal `<code>` would split wrong. `link.mjs` refuses
  rather than emit a broken URL.
- The name becomes the recipient's script name, suffixed if they already have one.
- `--base http://localhost:5173/` targets a locally served editor.

## Does the site run the same code?

The site copies its 4.x runtime from npm, so it can be compared exactly.
`node scripts/check-site.mjs` says whether the wasm and the worker are
byte-identical to the installed ones. They were for 4.0.0. If they differ, the
site has moved to a newer 4.x: update the pinned version in `package.json`.
