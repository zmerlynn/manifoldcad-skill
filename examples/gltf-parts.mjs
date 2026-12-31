// Two disjoint parts as separate GLTFNodes with distinct materials.
// Exercises the getGLTFNodes() path rather than exporting a bare Manifold.
import {CrossSection, GLTFNode, getGLTFNodes, Manifold} from 'manifold-cad/manifoldCAD';

const {cylinder} = Manifold;

// A hex nut: hexagonal prism minus a bore.
const hex = CrossSection.circle(16, 6).extrude(10, 1, 0, 1, true);
const nut = hex.subtract(cylinder(12, 8, 8, 48, true));

// A matching stud that passes through it.
const stud = cylinder(40, 7.6, 7.6, 48, true);

// The whole assembly sits on a parent node, so part transforms compose: each
// part's reported bbox is world space, parent offset included.
const root = new GLTFNode();
root.translation = [0, 0, 5];

const nutNode = new GLTFNode(root);
nutNode.name = 'nut';
nutNode.manifold = nut;
nutNode.material = {baseColorFactor: [0.72, 0.72, 0.76], metallic: 1, roughness: 0.35};

// A real transform, not a no-op: the stud is built at the origin and moved
// here, so validation has to apply it to report where the part actually is.
const studNode = new GLTFNode(root);
studNode.name = 'stud';
studNode.manifold = stud;
studNode.translation = [30, 0, 0];
studNode.rotation = [0, 90, 0];
studNode.material = {baseColorFactor: [0.85, 0.55, 0.15], metallic: 1, roughness: 0.5};

export default getGLTFNodes();
