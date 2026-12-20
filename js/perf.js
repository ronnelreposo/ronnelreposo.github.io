import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, textSprite, reducedMotion } from './stage.js';
import { renderCode, writer } from './code.js';

const BEFORE = `// match each order to its customer
for (const order of orders) {
  for (const customer of customers) {
    if (customer.id === order.customerId) {
      order.customer = customer;
    }
  }
}`;
const AFTER = `// index once, then look up
const byId = new Map(customers.map(c => [c.id, c]));

for (const order of orders) {
  order.customer = byId.get(order.customerId);
}`;

const N = 16, GAP = 0.32;
// Phase boundaries, in seconds of one loop.
const T = { type1: 3.2, run1: 8, hold1: 9.4, erase: 10.4, type2: 13, index: 14.2, look: 16.4, end: 20 };

export function initPerf(el, codeEl, opsEl, bigEl) {
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(3.4, 6.4, 6.6);
  let time = reducedMotion ? T.look + 1 : 0, lastOps = -1, lastBig = '';
  const writeCode = writer(codeEl);

  const { renderer, scene } = createStage(el, camera, dt => {
    if (!reducedMotion) time = (time + dt) % T.end;
    draw(time);
    controls.update();
  });

  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.3);
  key.position.set(3, 8, 5);
  scene.add(key);

  const span = (N - 1) * GAP;
  const cellPos = (i, j) => new THREE.Vector3(j * GAP - span / 2, 0, i * GAP - span / 2 + 0.4);
  const idxPos = j => new THREE.Vector3(j * GAP - span / 2, 0, -span / 2 - 0.75);

  const box = new THREE.BoxGeometry(0.24, 0.12, 0.24);
  const cells = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 0.5 }), N * N);
  const index = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 0.5 }), N);
  const m = new THREE.Matrix4();
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) cells.setMatrixAt(i * N + j, m.makeTranslation(cellPos(i, j)));
  for (let j = 0; j < N; j++) index.setMatrixAt(j, m.makeTranslation(idxPos(j)));
  scene.add(cells, index);

  const cursor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshBasicMaterial({ color: 0xff6b6b, transparent: true, opacity: 0.35, depthWrite: false }));
  scene.add(cursor);

  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
  const beams = new THREE.LineSegments(beamGeo, new THREE.LineBasicMaterial({ color: 0x6fe0a0, transparent: true, opacity: 0.8 }));
  scene.add(beams);

  // Each order matches exactly one customer, in a fixed shuffled order.
  const perm = [11, 3, 14, 0, 7, 9, 2, 15, 5, 12, 1, 8, 13, 4, 10, 6];
  perm.forEach((j, i) => {
    const a = idxPos(j), b = cellPos(i, j);
    beamGeo.attributes.position.setXYZ(2 * i, a.x, a.y + 0.08, a.z);
    beamGeo.attributes.position.setXYZ(2 * i + 1, b.x, b.y + 0.08, b.z);
  });

  const lab = (text, x, z, color) => { const s = textSprite(text, { height: 0.2, weight: 500, color, mono: true }); s.position.set(x, 0.35, z); scene.add(s); };
  lab('customers', 0, span / 2 + 0.95, '#8fa3b8');
  lab('orders', -span / 2 - 1.0, 0.4, '#8fa3b8');
  lab('index · built once', 0, -span / 2 - 1.25, '#f5b35c');

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.target.set(0, 0, 0);

  const C = {
    base: new THREE.Color(0x1d2b3a), seen: new THREE.Color(0x5b2f3a), flash: new THREE.Color(0xff6b6b),
    hit: new THREE.Color(0x6fe0a0), idxOff: new THREE.Color(0x2a2f24), idxOn: new THREE.Color(0xf5b35c),
  };

  function draw(t) {
    let code, mark = [], markClass = 'hot', caret = false, ops = 0, big = 'O(n²)', visited = 0, built = 0, looked = 0, after = false;
    if (t < T.type1) { code = BEFORE.slice(0, Math.floor((t / T.type1) * BEFORE.length)); caret = true; }
    else if (t < T.hold1) {
      code = BEFORE; mark = [2, 3, 4];
      visited = t < T.run1 ? Math.ceil(((t - T.type1) / (T.run1 - T.type1)) * N * N) : N * N;
      ops = visited;
    } else if (t < T.erase) {
      code = BEFORE.slice(0, Math.floor((1 - (t - T.hold1) / (T.erase - T.hold1)) * BEFORE.length)); caret = true;
      visited = N * N; ops = N * N;
    } else if (t < T.type2) {
      code = AFTER.slice(0, Math.floor(((t - T.erase) / (T.type2 - T.erase)) * AFTER.length)); caret = true; big = 'O(n)'; after = true;
    } else {
      code = AFTER; markClass = 'cool'; big = 'O(n)'; after = true;
      built = t < T.index ? Math.ceil(((t - T.type2) / (T.index - T.type2)) * N) : N;
      looked = t < T.index ? 0 : t < T.look ? Math.ceil(((t - T.index) / (T.look - T.index)) * N) : N;
      mark = t < T.index ? [1] : [3, 4];
      ops = built + looked;
    }

    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const c = i * N + j;
      let col = C.base;
      if (!after && c < visited) col = c === visited - 1 && visited < N * N ? C.flash : perm[i] === j ? C.hit : C.seen;
      if (after && i < looked && perm[i] === j) col = C.hit;
      cells.setColorAt(c, col);
    }
    for (let j = 0; j < N; j++) index.setColorAt(j, j < built ? C.idxOn : C.idxOff);
    cells.instanceColor.needsUpdate = true;
    index.instanceColor.needsUpdate = true;
    beamGeo.setDrawRange(0, looked * 2);

    cursor.visible = (!after && visited > 0 && visited < N * N) || (after && looked > 0 && looked < N);
    if (cursor.visible) {
      const p = after ? cellPos(looked - 1, perm[looked - 1]) : cellPos(Math.floor((visited - 1) / N), (visited - 1) % N);
      cursor.position.copy(p);
      cursor.material.color.set(after ? 0x6fe0a0 : 0xff6b6b);
    }

    writeCode(renderCode(code, mark, markClass, caret));
    if (ops !== lastOps) { opsEl.textContent = ops.toLocaleString('en-US'); lastOps = ops; }
    if (big !== lastBig) { bigEl.textContent = big; bigEl.className = 'big ' + (big === 'O(n)' ? 'good' : 'bad'); lastBig = big; }
  }
  draw(time);
}
