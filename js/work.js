import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, textSprite, reducedMotion } from './stage.js';

const LANES = [
  { name: 'client talks', color: 0xe879c6 },
  { name: 'requirements', color: 0xe879c6 },
  { name: 'design', color: 0x5ab0ff },
  { name: 'research', color: 0x5ab0ff },
  { name: 'architecture', color: 0x5ab0ff },
  { name: 'planning', color: 0xf5b35c },
  { name: 'prototype · build', color: 0x6fe0a0 },
];
const X0 = -5, X1 = 5, RUN = 14, CYCLE = 18;
const laneY = i => 2.4 - i * 0.8;
const RELEASES = [-2.4, 0.2, 2.6, 4.6];
// Feedback between lanes: [x, from lane, to lane].
const LINKS = [[-4.3, 0, 1], [-3.5, 1, 6], [-2.6, 6, 0], [-1.7, 3, 4], [-0.6, 0, 2], [0.6, 6, 0], [1.5, 5, 6], [2.3, 0, 1], [3.5, 6, 0], [4.2, 4, 6]];

function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function initWork(el, readout) {
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0.8, 0.8, 12.6);
  let time = reducedMotion ? RUN + 1 : 0, readoutTimer = 0, cursorX = X0, shipped = 0;

  const { renderer, scene } = createStage(el, camera, dt => {
    if (!reducedMotion) time = (time + dt) % CYCLE;
    draw(time);
    controls.update();
    readoutTimer -= dt;
    if (readoutTimer <= 0) {
      const week = Math.max(1, Math.ceil(((cursorX - X0) / (X1 - X0)) * 12));
      readout.textContent = `week ${week}  ·  ${shipped} core release${shipped === 1 ? '' : 's'} shipped  ·  every lane active at once`;
      readoutTimer = 0.15;
    }
  });
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(3, 6, 8);
  scene.add(key);

  const world = new THREE.Group();
  world.rotation.set(0.1, -0.2, 0);
  scene.add(world);

  const rand = rng(7);
  const blocks = [];
  LANES.forEach((lane, i) => {
    const rail = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(X0, laneY(i), 0), new THREE.Vector3(X1, laneY(i), 0)]),
      new THREE.LineBasicMaterial({ color: 0x1f2b38 }));
    world.add(rail);
    const label = textSprite(lane.name, { height: 0.2, weight: 500, color: '#8fa3b8', mono: true });
    label.position.set(X0 - 0.35 - label.scale.x / 2, laneY(i), 0);
    world.add(label);
    let x = X0 + rand() * 0.4;
    while (x < X1 - 0.2) {
      const len = Math.min(0.5 + rand() * 1.1, X1 - x);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: lane.color, emissive: lane.color, emissiveIntensity: 0.15, roughness: 0.5 }));
      world.add(mesh);
      blocks.push({ x, len, lane: i, mesh });
      x += len + 0.12 + rand() * 0.35;
    }
  });

  const cursor = new THREE.Mesh(new THREE.BoxGeometry(0.03, 6.1, 0.03), new THREE.MeshBasicMaterial({ color: 0x5ad1ff }));
  world.add(cursor);
  const nowLabel = textSprite('now', { height: 0.18, weight: 500, color: '#5ad1ff', mono: true });
  world.add(nowLabel);

  const gates = RELEASES.map((x, k) => {
    const gate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 6.1, 0.9), new THREE.MeshBasicMaterial({ color: 0x6fe0a0, transparent: true, opacity: 0, depthWrite: false }));
    gate.position.set(x, 0, 0);
    world.add(gate);
    const label = textSprite(`v0.${k + 1}`, { height: 0.24, weight: 600, color: '#6fe0a0', mono: true });
    label.position.set(x, 3.4, 0);
    world.add(label);
    return { x, gate, label };
  });

  // The application grows by one layer with every release.
  const appX = X1 + 1.6;
  const layers = RELEASES.map((_, k) => {
    const g = new THREE.Group();
    for (let c = 0; c < 4; c++) {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), new THREE.MeshStandardMaterial({ color: 0x6fe0a0, emissive: 0x6fe0a0, emissiveIntensity: 0.2, roughness: 0.4 }));
      cube.position.set((c % 2) * 0.48 - 0.24, 0, Math.floor(c / 2) * 0.48 - 0.24);
      g.add(cube);
    }
    g.position.set(appX, -2.4 + k * 0.5, 0);
    world.add(g);
    return g;
  });
  const appLabel = textSprite('application', { height: 0.2, weight: 500, color: '#8fa3b8', mono: true });
  appLabel.position.set(appX, -3.05, 0);
  world.add(appLabel);

  const links = LINKS.map(([x, a, b]) => {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, laneY(a), 0.2), new THREE.Vector3(x + 0.35, (laneY(a) + laneY(b)) / 2, 1.4), new THREE.Vector3(x + 0.5, laneY(b), 0.2));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(32)), new THREE.LineBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0 }));
    const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    world.add(line, pulse);
    return { x, curve, line, pulse };
  });

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.target.set(0.6, 0, 0);

  function draw(t) {
    cursorX = X0 + Math.min(1, t / RUN) * (X1 - X0);
    cursor.position.set(cursorX, 0, 0);
    nowLabel.position.set(cursorX, -3.4, 0);
    cursor.visible = nowLabel.visible = t < RUN;

    blocks.forEach(b => {
      const shown = Math.max(0, Math.min(b.len, cursorX - b.x));
      b.mesh.visible = shown > 0.01;
      if (!b.mesh.visible) return;
      b.mesh.scale.x = shown;
      b.mesh.position.set(b.x + shown / 2, laneY(b.lane), 0);
      b.mesh.material.emissiveIntensity = cursorX < b.x + b.len && t < RUN ? 0.55 : 0.12;
    });

    shipped = 0;
    gates.forEach((g, k) => {
      const since = cursorX - g.x;
      const on = since >= 0;
      if (on) shipped++;
      g.gate.material.opacity = on ? Math.max(0.12, 0.6 - since * 0.4) : 0;
      g.label.visible = on;
      layers[k].visible = on;
      layers[k].scale.setScalar(on ? Math.min(1, 0.4 + since * 2) : 0.01);
    });

    links.forEach(l => {
      const k = (cursorX - l.x) / 0.7;
      l.line.material.opacity = k < 0 ? 0 : Math.max(0.15, 0.9 - (cursorX - l.x) * 0.25);
      l.pulse.visible = k >= 0 && k <= 1;
      if (l.pulse.visible) l.pulse.position.copy(l.curve.getPoint(k));
    });
  }
  draw(time);
}
