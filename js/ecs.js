import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, textSprite, reducedMotion } from './stage.js';
import { renderCode, writer } from './code.js';

const BEFORE = `// one edit copies every level above it
state = {
  ...state,
  layers: state.layers.map(l => l.id !== layerId ? l : {
    ...l,
    groups: l.groups.map(g => g.id !== groupId ? g : {
      ...g,
      shapes: g.shapes.map(s =>
        s.id !== id ? s : { ...s, rotation }),
    }),
  }),
};`;
const AFTER = `// entities are ids, components are flat tables
const rotation = new Map<EntityId, number>();

rotation.set(id, angle);              // one write

// a system reads one table, start to finish
for (const [id, angle] of rotation) {
  draw(id, angle);
}`;

// Seconds within one loop.
const T = { type1: 3.4, scan: 6.4, copy: 8.4, hold1: 9.6, morph: 11.2, type2: 13.6, write: 14.6, sweep: 17.6, hold2: 19.4, back: 20.8 };
const ROWS = ['transform', 'rotation', 'image', 'selection'], COLS = 10;
const ease = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const phase = (t, a, b) => ease((t - a) / (b - a));

export function initEcs(el, codeEl, modelEl, opsEl) {
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0.25, 12.6);
  let time = reducedMotion ? T.sweep + 0.5 : 0;
  const writeCode = writer(codeEl), writeModel = writer(modelEl), writeOps = writer(opsEl);

  const { renderer, scene } = createStage(el, camera, dt => {
    if (!reducedMotion) time = (time + dt) % T.back;
    draw(time);
    controls.update();
  });
  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(3, 6, 8);
  scene.add(key);

  // scene → 3 layers → 3 groups each → 3 shapes each
  const nodes = [];
  const add = (level, parent, x) => { nodes.push({ level, parent, tree: new THREE.Vector3(x, [2.5, 1.0, -0.5, -2.0][level], 0) }); return nodes.length - 1; };
  const root = add(0, -1, 0);
  for (let b = 0; b < 3; b++) {
    const bi = add(1, root, (b - 1) * 3.4);
    for (let i = 0; i < 3; i++) {
      const ii = add(2, bi, (b - 1) * 3.4 + (i - 1) * 1.12);
      for (let a = 0; a < 3; a++) add(3, ii, (b - 1) * 3.4 + (i - 1) * 1.12 + (a - 1) * 0.36);
    }
  }
  nodes.forEach((n, k) => {
    const row = Math.floor(k / COLS), col = k % COLS;
    n.grid = new THREE.Vector3((col - (COLS - 1) / 2) * 0.72, 1.35 - row * 0.9, 0);
  });

  // The edited shape and the path the nested update has to copy.
  const leaf = 30;
  const path = [];
  for (let k = leaf; k !== -1; k = nodes[k].parent) path.push(k);
  const scans = [1, 2, 3].map(level => nodes.map((_, k) => k).filter(k => nodes[k].level === level && nodes[k].parent === path[path.length - level]));
  const scanned = scans.flat();
  const WRITE = COLS + 6;

  const cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ roughness: 0.45 }), nodes.length);
  scene.add(cubes);
  const ghosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshBasicMaterial({ color: 0xf5b35c, transparent: true, opacity: 0.55, depthWrite: false }), path.length);
  scene.add(ghosts);

  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nodes.length * 6), 3));
  const edges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x3a4d62, transparent: true, opacity: 1 }));
  scene.add(edges);

  const sweepBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.5), new THREE.MeshBasicMaterial({ color: 0x5ad1ff, transparent: true, opacity: 0.7 }));
  scene.add(sweepBar);

  const treeLabels = ['scene', 'layers', 'groups', 'shapes'].map((t, i) => {
    const s = textSprite(t, { height: 0.26, weight: 500, color: '#8fa3b8', mono: true });
    s.position.set(-6.3, [2.5, 1.0, -0.5, -2.0][i], 0);
    scene.add(s);
    return s;
  });
  const rowLabels = ROWS.map((t, i) => {
    const s = textSprite(t, { height: 0.26, weight: 500, color: i === 1 ? '#5ad1ff' : '#8fa3b8', mono: true });
    s.position.set(-5.0, 1.35 - i * 0.9, 0);
    scene.add(s);
    return s;
  });
  const entityLabel = textSprite('entities  0 → 39', { height: 0.24, weight: 500, color: '#8fa3b8', mono: true });
  entityLabel.position.set(0, 2.15, 0);
  scene.add(entityLabel);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;

  const C = { base: new THREE.Color(0x2a3a4c), scan: new THREE.Color(0x5ad1ff), path: new THREE.Color(0xf5b35c), write: new THREE.Color(0x6fe0a0), swept: new THREE.Color(0x2f6f8f) };
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);

  function draw(t) {
    // 0 = tree, 1 = tables
    const f = t < T.hold1 ? 0 : t < T.morph ? phase(t, T.hold1, T.morph) : t < T.hold2 ? 1 : 1 - phase(t, T.hold2, T.back);
    const nested = t < T.morph;

    const scanCount = t < T.type1 ? 0 : Math.round(phase(t, T.type1, T.scan) * scanned.length);
    const copyCount = t < T.scan ? 0 : Math.round(phase(t, T.scan, T.copy) * path.length);
    const wrote = t >= T.type2 && t < T.hold2 + 0.6;
    const swept = t < T.write ? -1 : Math.floor(phase(t, T.write, T.sweep) * COLS);

    nodes.forEach((n, k) => {
      p.lerpVectors(n.tree, n.grid, f);
      cubes.setMatrixAt(k, m.compose(p, q, one));
      let col = C.base;
      if (nested && f === 0) {
        const si = scanned.indexOf(k);
        if (si !== -1 && si < scanCount) col = C.scan;
        const pi = path.indexOf(k);
        if (pi !== -1 && pi < copyCount) col = C.path;
      } else if (!nested) {
        const row = Math.floor(k / COLS), c = k % COLS;
        if (row === 1 && c <= swept) col = C.swept;
        if (k === WRITE && wrote) col = C.write;
      }
      cubes.setColorAt(k, col);
      const par = n.parent === -1 ? k : n.parent;
      const a = nodes[par];
      const pa = new THREE.Vector3().lerpVectors(a.tree, a.grid, f);
      edgeGeo.attributes.position.setXYZ(2 * k, p.x, p.y, p.z);
      edgeGeo.attributes.position.setXYZ(2 * k + 1, pa.x, pa.y, pa.z);
    });
    cubes.instanceMatrix.needsUpdate = true;
    cubes.instanceColor.needsUpdate = true;
    edgeGeo.attributes.position.needsUpdate = true;
    edges.material.opacity = 1 - f;

    path.forEach((k, i) => {
      const show = nested && f === 0 && i < copyCount;
      p.copy(nodes[k].tree).add(new THREE.Vector3(0.32, 0.32, 0.3));
      ghosts.setMatrixAt(i, m.compose(p, q, show ? one : new THREE.Vector3(0, 0, 0)));
    });
    ghosts.instanceMatrix.needsUpdate = true;

    treeLabels.forEach(s => { s.material.opacity = 1 - f; });
    rowLabels.forEach(s => { s.material.opacity = f; });
    entityLabel.material.opacity = f;
    sweepBar.visible = !nested && swept >= 0 && t < T.sweep;
    if (sweepBar.visible) sweepBar.position.set((Math.min(swept, COLS - 1) - (COLS - 1) / 2) * 0.72, 1.35 - 0.9, 0);

    let code, mark = [], cls = 'hot', caret = false;
    if (t < T.type1) { code = BEFORE.slice(0, Math.floor((t / T.type1) * BEFORE.length)); caret = true; }
    else if (t < T.hold1) { code = BEFORE; mark = [3, 5, 7, 8]; }
    else if (t < T.morph) { code = BEFORE.slice(0, Math.floor((1 - phase(t, T.hold1, T.morph)) * BEFORE.length)); caret = true; }
    else if (t < T.type2) { code = AFTER.slice(0, Math.floor(((t - T.morph) / (T.type2 - T.morph)) * AFTER.length)); caret = true; }
    else if (t < T.write) { code = AFTER; mark = [3]; cls = 'cool'; }
    else { code = AFTER; mark = [6, 7]; cls = 'cool'; }
    writeCode(renderCode(code, mark, cls, caret));

    if (nested) {
      writeModel('Nested');
      modelEl.className = 'big bad';
      writeOps(String(scanCount + copyCount));
    } else {
      writeModel('ECS');
      modelEl.className = 'big good';
      writeOps(t >= T.type2 ? '1' : '0');
    }
  }
  draw(time);
}
