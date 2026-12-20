import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, textSprite, reducedMotion } from './stage.js';
import { writer } from './code.js';

// Seconds within one loop.
const T = { pbt: 10, fail: 11.8, minimal: 13.6, fix: 14.5, pass: 16.6, rootDone: 17.4, end: 22 };
const PULSE = 0.5;

// The agent tree spawns over time: parent, label, spawn time, finish time.
const AGENTS = [
  { parent: -1, label: 'lead', at: 0, done: T.rootDone, pos: [0, 2.7, 0] },
  { parent: 0, label: 'research', at: 1.2, done: 8.6, pos: [-2.6, 1.3, 0] },
  { parent: 0, label: 'implement', at: 1.6, done: 8.8, pos: [0, 1.3, 0] },
  { parent: 0, label: 'verify', at: 2.0, done: 17, pos: [2.6, 1.3, 0] },
  { parent: 1, label: 'read', at: 2.8, done: 8.0, pos: [-3.4, -0.1, 0] },
  { parent: 1, label: 'read', at: 3.1, done: 7.6, pos: [-1.8, -0.1, 0] },
  { parent: 2, label: 'adapter', at: 3.4, done: 8.2, pos: [-0.5, -0.1, 0] },
  { parent: 2, label: 'types', at: 3.7, done: 8.4, pos: [0.6, -0.1, 0] },
  { parent: 4, label: 'scan', at: 4.4, done: 7.2, pos: [-4.0, -1.5, 0] },
  { parent: 4, label: 'scan', at: 4.7, done: 7.4, pos: [-2.8, -1.5, 0] },
];

const LOG = [
  [0.1, 'lead · plan the change, split it into parts'],
  [1.2, '  research · map every call site'],
  [1.6, '  implement · adapter and types'],
  [2.0, '  verify · property tests'],
  [2.8, '    read · module A'],
  [3.1, '    read · module B'],
  [3.4, '    adapter · draft'],
  [3.7, '    types · draft'],
  [4.4, '      scan · recurse, smaller context'],
  [7.2, '  ✓ results merged up the tree'],
  [T.pbt, 'fast-check · decode(encode(x)) = x'],
  [T.fail, '  ✗ counterexample found, shrinking'],
  [T.minimal, '  ✗ minimal case: x = ""'],
  [T.fix, '  fix · handle the empty input'],
  [T.pass, '  ✓ 1,000 runs pass'],
];

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const logLine = l => {
  const h = esc(l);
  if (l.includes('✓')) return `<span class="ok">${h}</span>`;
  if (l.includes('✗')) return `<span class="err">${h}</span>`;
  const i = h.indexOf(' · ');
  return i < 0 ? h : `${h.slice(0, i)}<span class="dim">${h.slice(i)}</span>`;
};
const clamp01 = x => Math.max(0, Math.min(1, x));

export function initAgents(el, logEl, countEl, runsEl) {
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0.2, 0.3, 11.2);
  let time = reducedMotion ? T.pass + 1 : 0;
  const writeLog = writer(logEl), writeCount = writer(countEl), writeRuns = writer(runsEl);

  const { renderer, scene } = createStage(el, camera, dt => {
    if (!reducedMotion) time = (time + dt) % T.end;
    draw(time);
    controls.update();
  });
  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.3);
  key.position.set(3, 6, 8);
  scene.add(key);

  const C = { idle: new THREE.Color(0x2a3a4c), work: new THREE.Color(0x5ad1ff), done: new THREE.Color(0x6fe0a0), fail: new THREE.Color(0xff6b6b) };
  const agents = AGENTS.map(a => {
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(a.parent === -1 ? 0.3 : 0.22), new THREE.MeshStandardMaterial({ color: C.work, emissive: C.work, emissiveIntensity: 0.4, flatShading: true }));
    mesh.position.set(...a.pos);
    scene.add(mesh);
    const label = textSprite(a.label, { height: 0.2, weight: 500, color: '#8fa3b8', mono: true });
    label.position.set(a.pos[0], a.pos[1] - 0.45, 0);
    scene.add(label);
    let edge = null;
    if (a.parent >= 0) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...AGENTS[a.parent].pos), mesh.position.clone()]);
      edge = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x3a4d62, transparent: true }));
      scene.add(edge);
    }
    return { ...a, mesh, label, edge };
  });

  const pulseGeo = new THREE.SphereGeometry(0.07, 12, 8);
  const pulses = agents.map(() => new THREE.Mesh(pulseGeo, new THREE.MeshBasicMaterial({ color: 0x5ad1ff })));
  pulses.forEach(p => scene.add(p));

  // The invariant is a ring; generated inputs that satisfy it land on it.
  const verify = agents[3];
  const ringC = new THREE.Vector3(2.6, -1.9, 0), ringR = 1.15;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.025, 8, 96), new THREE.MeshBasicMaterial({ color: 0x6fe0a0, transparent: true, opacity: 0.8 }));
  ring.position.copy(ringC);
  ring.rotation.x = Math.PI / 2.6;
  scene.add(ring);
  const ringLabel = textSprite('invariant', { height: 0.2, weight: 500, color: '#6fe0a0', mono: true });
  ringLabel.position.set(ringC.x, ringC.y - 0.95, 0);
  scene.add(ringLabel);

  const onRing = a => new THREE.Vector3(Math.cos(a) * ringR, 0, Math.sin(a) * ringR).applyEuler(ring.rotation).add(ringC);
  const SHOTS = [];
  for (let i = 0; i < 20; i++) SHOTS.push({ at: T.pbt + (i / 20) * (T.fail - T.pbt - 0.4), a: i * 2.399, fail: i === 19 });
  for (let i = 0; i < 46; i++) SHOTS.push({ at: T.fix + 0.2 + (i / 46) * (T.pass - T.fix - 0.6), a: i * 2.399 + 1.1, fail: false });
  const shotGeo = new THREE.SphereGeometry(0.06, 10, 8);
  const shots = SHOTS.map(() => { const m = new THREE.Mesh(shotGeo, new THREE.MeshBasicMaterial({ color: 0x6fe0a0 })); scene.add(m); return m; });
  const offRing = ringC.clone().add(new THREE.Vector3(1.9, 0.5, 0));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;

  const from = new THREE.Vector3(), to = new THREE.Vector3();

  function draw(t) {
    let live = 0;
    agents.forEach((a, i) => {
      const born = t >= a.at + (a.parent >= 0 ? PULSE : 0);
      a.mesh.visible = born; a.label.visible = born;
      if (a.edge) { a.edge.visible = t >= a.at; }
      if (born) live++;
      const done = t >= a.done;
      const failing = i === 3 && t >= T.fail && t < T.fix;
      const col = failing ? C.fail : done ? C.done : C.work;
      a.mesh.material.color.copy(col);
      a.mesh.material.emissive.copy(col);
      a.mesh.material.emissiveIntensity = done ? 0.25 : 0.45 + 0.25 * Math.sin(t * 6 + i);
      if (!reducedMotion) a.mesh.rotation.y = t * 1.5 + i;

      // A task pulse travels down when an agent is spawned; a result pulse travels up when it finishes.
      const p = pulses[i];
      p.visible = false;
      if (a.parent >= 0) {
        const par = agents[a.parent].mesh.position, me = a.mesh.position;
        if (t >= a.at && t < a.at + PULSE) { p.visible = true; p.position.lerpVectors(par, me, (t - a.at) / PULSE); p.material.color.copy(C.work); }
        if (t >= a.done && t < a.done + PULSE) { p.visible = true; p.position.lerpVectors(me, par, (t - a.done) / PULSE); p.material.color.copy(C.done); }
      }
    });

    SHOTS.forEach((s, i) => {
      const m = shots[i];
      const k = clamp01((t - s.at) / 0.7);
      m.visible = t >= s.at && t < T.end - 0.5 && !(i < 20 && t >= T.fix && !s.fail);
      if (!m.visible) return;
      from.copy(verify.mesh.position);
      if (s.fail) {
        if (t < T.fail) to.copy(offRing);
        else if (t < T.fix) to.lerpVectors(offRing, onRing(s.a), clamp01((t - T.fail) / (T.minimal - T.fail)) * 0.55);
        else to.copy(onRing(s.a));
      } else to.copy(onRing(s.a));
      m.position.lerpVectors(from, to, k);
      m.position.y += Math.sin(k * Math.PI) * 0.5;
      const red = s.fail && t < T.fix;
      m.material.color.set(red ? 0xff6b6b : 0x6fe0a0);
      const shrink = s.fail && t >= T.fail && t < T.fix ? 1.8 - 0.9 * clamp01((t - T.fail) / (T.minimal - T.fail)) : s.fail && t < T.fix ? 1.8 : 1;
      m.scale.setScalar(shrink);
    });
    ring.material.color.set(t >= T.fail && t < T.fix ? 0xff6b6b : 0x6fe0a0);

    const runs = t < T.pbt ? 0 : t < T.fail ? Math.round(clamp01((t - T.pbt) / (T.fail - T.pbt)) * 137)
      : t < T.fix ? 137 : Math.round(clamp01((t - T.fix) / (T.pass - T.fix)) * 1000);
    writeRuns(runs.toLocaleString('en-US'));
    runsEl.className = 'big ' + (t >= T.fail && t < T.fix ? 'bad' : t >= T.pass ? 'good' : '');
    writeCount(String(live));
    writeLog(LOG.filter(([at]) => t >= at).map(([, l]) => logLine(l)).join('\n') + (reducedMotion ? '' : '<span class="caret"></span>'));
  }
  draw(time);
}
