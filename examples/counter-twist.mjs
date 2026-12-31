// Counter-twisted rosette columns, intersected.
import {CrossSection} from 'manifold-cad/manifoldCAD';

const LOBES = 5, R = 30, LOBE = 9, H = 110, N = 240;

const pts = [];
for (let i = 0; i < N; ++i) {
  const t = 2 * Math.PI * i / N;
  const rad = R + LOBE * Math.cos(LOBES * t);
  pts.push([rad * Math.cos(t), rad * Math.sin(t)]);
}
const rosette = new CrossSection(pts);

// nDivisions must be set deliberately when twisting: 160 steps over 110mm is
// ~0.7mm per step, fine enough that the 200-degree twist does not shear.
const column = (twist) => rosette.extrude(H, 160, twist, 0.55, true);

export default column(200).intersect(column(-200));
