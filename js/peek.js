import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, textSprite, damp, reducedMotion } from './stage.js';

const L = 10;
const smooth = x => x * x * (3 - 2 * x);
const TAU = Math.PI * 2;

// A generic tapered, twisted blade: round at the root, an airfoil towards the tip.
function section(s) {
  const chord = s < 0.2 ? 1.3 + 0.8 * smooth(s / 0.2) : 2.1 - 1.55 * ((s - 0.2) / 0.8);
  const thick = s < 0.2 ? 1 - 0.68 * smooth(s / 0.2) : 0.32 - 0.16 * ((s - 0.2) / 0.8);
  return { chord, thick, twist: 0.45 * (1 - s) };
}
function bladePoint(s, th, out = new THREE.Vector3()) {
  const { chord, thick, twist } = section(s);
  const c = Math.cos(th), sn = Math.sin(th);
  const z0 = 0.5 * chord * c;
  const y0 = 0.5 * chord * thick * sn * (1 - 0.4 * c * (1 - thick));
  const ct = Math.cos(twist), st = Math.sin(twist);
  return out.set(s * L - L / 2, y0 * ct - z0 * st, y0 * st + z0 * ct);
}
function bladeGeometry(nS = 90, nT = 64) {
  const pos = [], idx = [], p = new THREE.Vector3();
  for (let i = 0; i <= nS; i++) for (let j = 0; j <= nT; j++) {
    bladePoint(i / nS, (j / nT) * TAU, p);
    pos.push(p.x, p.y, p.z);
  }
  for (let i = 0; i < nS; i++) for (let j = 0; j < nT; j++) {
    const a = i * (nT + 1) + j, b = a + nT + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function ringPoints(s, n = 72) {
  return Array.from({ length: n }, (_, j) => bladePoint(s, (j / n) * TAU));
}
const lineMat = (color, opacity = 1) => new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
function dynLine(maxPoints, color, opacity, Kind = THREE.Line) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxPoints * 3), 3));
  g.setDrawRange(0, 0);
  return new Kind(g, lineMat(color, opacity));
}
function setPoints(obj, pts) {
  const a = obj.geometry.attributes.position;
  pts.forEach((p, i) => a.setXYZ(i, p.x, p.y, p.z));
  a.needsUpdate = true;
  obj.geometry.setDrawRange(0, pts.length);
  obj.geometry.computeBoundingSphere();
}
function dots(maxPoints, color, size) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxPoints * 3), 3));
  g.setDrawRange(0, 0);
  return new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: true, depthWrite: false }));
}
const label = (text, x, y, z, opts) => { const s = textSprite(text, { height: 0.2, weight: 500, color: '#8fa3b8', mono: true, ...opts }); s.position.set(x, y, z); return s; };

const VIEWS = {
  outside: { pos: [0.6, 6.4, 10.4], look: [0, 1.3, 0] },
  inside: { pos: [-0.4, 3.0, 7.4], look: [0.2, 0, 0] },
  sphere: { pos: [0.8, 1.2, 9.4], look: [0.8, 0, 0] },
};

export function initPeek(el, tabs, captions, readout) {
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
  camera.position.set(...VIEWS.outside.pos);
  const motion = reducedMotion ? 0 : 1;
  let t = 0, mode = 'outside', flying = 0, readoutTimer = 0;
  const camGoal = new THREE.Vector3(...VIEWS.outside.pos), lookGoal = new THREE.Vector3(...VIEWS.outside.look);

  const { renderer, scene } = createStage(el, camera, dt => {
    t += dt * motion;
    if (flying > 0) {
      flying -= dt;
      camera.position.x = damp(camera.position.x, camGoal.x, 4, dt);
      camera.position.y = damp(camera.position.y, camGoal.y, 4, dt);
      camera.position.z = damp(camera.position.z, camGoal.z, 4, dt);
      controls.target.lerp(lookGoal, 1 - Math.exp(-4 * dt));
    }
    groups[mode].update(t);
    controls.update();
    readoutTimer -= dt;
    if (readoutTimer <= 0) { readout.textContent = groups[mode].readout(); readoutTimer = 0.12; }
  });

  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(4, 8, 6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x5ad1ff, 0.5);
  fill.position.set(-6, -2, -4);
  scene.add(fill);

  const bladeGeo = bladeGeometry();
  const hitGeo = bladeGeometry(40, 32);
  const groups = { outside: buildOutside(bladeGeo, hitGeo), inside: buildInside(bladeGeo, hitGeo), sphere: buildSphere() };
  Object.values(groups).forEach(g => scene.add(g.root));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.target.set(...VIEWS.outside.look);
  controls.addEventListener('start', () => { flying = 0; });

  const setMode = m => {
    mode = m;
    Object.entries(groups).forEach(([k, g]) => { g.root.visible = k === m; });
    tabs.forEach(b => b.setAttribute('aria-selected', String(b.dataset.mode === m)));
    captions.forEach(p => { p.hidden = p.dataset.caption !== m; });
    camGoal.set(...VIEWS[m].pos);
    lookGoal.set(...VIEWS[m].look);
    flying = 1.6;
  };
  tabs.forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  setMode('outside');
}

// Remembers the most recent points, overwriting the oldest: a coverage trail.
function trail(max, color, size, opacity) {
  const pts = dots(max, color, size);
  pts.material.opacity = opacity;
  let head = 0, count = 0;
  const a = pts.geometry.attributes.position;
  return {
    points: pts,
    push(list) {
      list.forEach(p => { a.setXYZ(head, p.x, p.y, p.z); head = (head + 1) % max; count = Math.min(count + 1, max); });
      a.needsUpdate = true;
      pts.geometry.setDrawRange(0, count);
      pts.geometry.computeBoundingSphere();
    },
    clear() { head = 0; count = 0; pts.geometry.setDrawRange(0, 0); },
  };
}
const pingPong = (t, speed) => 0.5 - 0.5 * Math.cos(t * speed);

function buildOutside(bladeGeo, hitGeo) {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0x8ea4ba, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide })));
  const target = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  target.visible = false;
  target.updateMatrixWorld();

  const probe = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x5ad1ff, emissiveIntensity: 0.8 }));
  root.add(probe);
  const tag = label('camera', 0, 0, 0);
  root.add(tag);

  const NX = 12, NY = 8, K = 12, D = 1.0, HW = 0.72, HH = 0.46;
  const frustum = dynLine(16, 0x5ad1ff, 0.9, THREE.LineSegments);
  const far = dynLine(8, 0x5ad1ff, 0.12, THREE.LineSegments);
  const pixels = dots(NX * NY, 0x5ad1ff, 0.035);
  const hitLines = dynLine(NX * NY * 2, 0x5ad1ff, 0.28, THREE.LineSegments);
  const missLines = dynLine(NX * NY * 2, 0x7f8ea0, 0.06, THREE.LineSegments);
  const hitDots = dots(NX * NY, 0xbfefff, 0.07);
  const boxOnPlane = dynLine(4 * K + 1, 0xf5b35c, 1);
  const boxOnBlade = dynLine(4 * K + 1, 0xf5b35c, 1);
  boxOnBlade.material.depthTest = false;
  boxOnBlade.renderOrder = 5;
  const coverage = trail(5000, 0x5ad1ff, 0.05, 0.45);
  root.add(frustum, far, pixels, hitLines, missLines, hitDots, boxOnPlane, boxOnBlade, coverage.points);

  const ray = new THREE.Raycaster();
  const O = new THREE.Vector3(), f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const planePt = (px, py) => O.clone().addScaledVector(f, D).addScaledVector(r, px * HW).addScaledVector(u, py * HH);
  const cast = through => { ray.set(O, through.clone().sub(O).normalize()); return ray.intersectObject(target, false)[0]; };

  let angle = 0, along = 0, hits = 0, lastDrop = 0, lastU = 0;
  const update = time => {
    const k = pingPong(time, 0.32);
    along = k;
    O.set(-3.9 + 7.8 * k, 4.0, 1.9);
    f.set(O.x, 0, 0).sub(O).normalize();
    r.crossVectors(f, up).normalize();
    u.crossVectors(r, f).normalize();
    probe.position.copy(O);
    tag.position.set(O.x, O.y + 0.4, O.z);
    if (Math.abs(k - lastU) > 0.5) coverage.clear();

    const corners = [planePt(-1, -1), planePt(1, -1), planePt(1, 1), planePt(-1, 1)];
    setPoints(frustum, corners.flatMap((c, i) => [O, c, c, corners[(i + 1) % 4]]));
    setPoints(far, corners.flatMap(c => [c, O.clone().add(c.clone().sub(O).multiplyScalar(5))]));

    const px = [], hl = [], ml = [], hd = [];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const p = planePt((i / (NX - 1)) * 2 - 1, (j / (NY - 1)) * 2 - 1);
      px.push(p);
      const h = cast(p);
      if (h) { hl.push(O, h.point); hd.push(h.point); } else ml.push(O, O.clone().add(p.clone().sub(O).multiplyScalar(5)));
    }
    hits = hd.length;
    setPoints(pixels, px); setPoints(hitLines, hl); setPoints(missLines, ml); setPoints(hitDots, hd);
    if (time - lastDrop > 0.12) { coverage.push(hd); lastDrop = time; }
    if (time < lastDrop) lastDrop = time;
    lastU = k;

    angle = (time * 0.5) % TAU;
    const ca = Math.cos(angle), sa = Math.sin(angle), box = [];
    const local = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let e = 0; e < 4; e++) {
      const [ax, ay] = local[e], [bx, by] = local[(e + 1) % 4];
      for (let q = 0; q < K; q++) {
        const w = q / K, lx = (ax + (bx - ax) * w) * 0.28, ly = (ay + (by - ay) * w) * 0.11;
        box.push([(lx * ca - ly * sa) / HW, (lx * sa + ly * ca) / HH]);
      }
    }
    const onPlane = box.map(([a, b]) => planePt(a, b));
    onPlane.push(onPlane[0]);
    setPoints(boxOnPlane, onPlane);
    const onBlade = [];
    let last = null;
    onPlane.forEach(p => { const h = cast(p); if (h) last = h.point.clone().addScaledVector(h.face.normal, 0.02); if (last) onBlade.push(last); });
    setPoints(boxOnBlade, onBlade);
  };
  root.visible = false;
  return { root, update, readout: () => `camera at ${Math.round(along * 100)}% of span  ·  box rotation ${Math.round((angle * 180) / Math.PI)}°  ·  ${hits} of ${NX * NY} pixel rays on the surface` };
}

function buildInside(bladeGeo, hitGeo) {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0x8ea4ba, roughness: 0.6, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })));
  for (let s = 0.04; s < 1; s += 0.06) {
    const pts = ringPoints(s); pts.push(pts[0]);
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat(0x7f8ea0, 0.28)));
  }
  const targets = [new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))];
  [-0.35, 0.3].forEach(cw => {
    const th = Math.acos(cw), pos = [], idx = [], n = 60;
    for (let i = 0; i <= n; i++) {
      const s = 0.1 + (0.86 * i) / n, a = bladePoint(s, th), b = bladePoint(s, -th);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      if (i < n) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const web = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xf5b35c, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
    root.add(web);
    targets.push(web);
  });
  targets[0].visible = false;
  targets.forEach(m => m.updateMatrixWorld());

  const probe = new THREE.Group();
  probe.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.2), new THREE.MeshStandardMaterial({ color: 0xdfe8f0, roughness: 0.4 })));
  const lens = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x5ad1ff, emissiveIntensity: 1 }));
  lens.position.x = 0.2;
  probe.add(lens);
  root.add(probe);
  const tag = label('camera', 0, 0, 0);
  root.add(tag);

  const NR = 36;
  const fan = dynLine(NR * 2, 0x5ad1ff, 0.4, THREE.LineSegments);
  const fanHits = dots(NR, 0xbfefff, 0.08);
  const slice = dynLine(97, 0x5ad1ff, 1);
  slice.material.depthTest = false;
  slice.renderOrder = 5;
  const coverage = trail(4000, 0x5ad1ff, 0.045, 0.4);
  root.add(fan, fanHits, slice, coverage.points);

  const ray = new THREE.Raycaster();
  const P = new THREE.Vector3();
  let along = 0, hits = 0, lastDrop = 0, lastK = 0;
  const update = time => {
    const k = pingPong(time, 0.28);
    along = 0.04 + 0.74 * k;
    if (Math.abs(k - lastK) > 0.5) coverage.clear();
    lastK = k;
    P.set(along * L - L / 2, 0, 0);
    const { chord, thick } = section(along);
    probe.position.copy(P);
    probe.scale.setScalar(Math.min(1, chord * thick * 2.2));
    tag.position.set(P.x, P.y + 0.75, P.z);

    const segs = [], hd = [];
    for (let i = 0; i < NR; i++) {
      const phi = (i / NR) * TAU + time * 1.2;
      const spread = 0.12 + 0.3 * (0.5 + 0.5 * Math.sin(time * 0.8 + i));
      ray.set(P, new THREE.Vector3(1, spread * Math.sin(phi), spread * 1.6 * Math.cos(phi)).normalize());
      const h = ray.intersectObjects(targets, false)[0];
      if (h) { segs.push(P, h.point); hd.push(h.point); }
    }
    hits = hd.length;
    setPoints(fan, segs);
    setPoints(fanHits, hd);
    if (time - lastDrop > 0.1) { coverage.push(hd); lastDrop = time; }
    if (time < lastDrop) lastDrop = time;
    const ring = ringPoints(Math.min(0.97, along + 0.07), 96);
    ring.push(ring[0]);
    setPoints(slice, ring);
  };
  root.visible = false;
  return { root, update, readout: () => `camera at ${Math.round(along * 100)}% of span from the root  ·  cross-section just ahead  ·  ${hits} of ${NR} rays on the inner surface` };
}

function buildSphere() {
  const root = new THREE.Group();
  const C = new THREE.Vector3(-2.7, 0, 0), R = 2.4;
  const P0 = new THREE.Vector3(4.3, 0, 0), W = 5.6, H = 2.8;
  const dir = (lon, lat) => new THREE.Vector3(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));
  const onSphere = (lon, lat) => C.clone().addScaledVector(dir(lon, lat), R);
  const onPlane = (lon, lat) => new THREE.Vector3(P0.x + (lon / Math.PI) * (W / 2), P0.y + (lat / (Math.PI / 2)) * (H / 2), P0.z);

  const grid = [], flat = [];
  for (let lat = -75; lat <= 75; lat += 15) {
    const a = (lat * Math.PI) / 180;
    for (let k = 0; k < 72; k++) grid.push(onSphere((k / 72) * TAU, a), onSphere(((k + 1) / 72) * TAU, a));
    flat.push(onPlane(-Math.PI, a), onPlane(Math.PI, a));
  }
  for (let lon = -180; lon < 180; lon += 30) {
    const a = (lon * Math.PI) / 180;
    for (let k = 0; k < 36; k++) grid.push(onSphere(a, -Math.PI / 2 + (k / 36) * Math.PI), onSphere(a, -Math.PI / 2 + ((k + 1) / 36) * Math.PI));
    flat.push(onPlane(a, -Math.PI / 2), onPlane(a, Math.PI / 2));
  }
  flat.push(onPlane(Math.PI, -Math.PI / 2), onPlane(Math.PI, Math.PI / 2));
  root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(grid), lineMat(0x2f5574, 0.8)));
  root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(flat), lineMat(0x2f5574, 0.8)));
  const shell = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), new THREE.MeshBasicMaterial({ color: 0x5ad1ff, transparent: true, opacity: 0.04, depthWrite: false }));
  shell.position.copy(C);
  root.add(shell);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: 0x5ad1ff, transparent: true, opacity: 0.04, depthWrite: false, side: THREE.DoubleSide }));
  sheet.position.copy(P0);
  root.add(sheet);
  const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x5ad1ff, emissiveIntensity: 0.9 }));
  eye.position.copy(C);
  root.add(eye);

  const K = 24;
  const boxS = dynLine(4 * K + 1, 0xf5b35c, 1), boxP = dynLine(4 * K + 1, 0xf5b35c, 1);
  const rays = dynLine(40, 0xf5b35c, 0.45, THREE.LineSegments);
  const links = dynLine(8, 0x9fb3c6, 0.25, THREE.LineSegments);
  const sweep = dynLine(64, 0x5ad1ff, 0.3, THREE.LineSegments);
  const marker = dots(2, 0xffffff, 0.16);
  root.add(boxS, boxP, rays, links, sweep, marker);
  root.add(label('viewer', C.x, C.y - 0.5, C.z + 0.2));
  root.add(label('sphere · what you see', C.x, C.y + R + 0.45, C.z, { color: '#5ad1ff' }));
  root.add(label('flat image · what is stored', P0.x, P0.y + H / 2 + 0.4, P0.z, { color: '#5ad1ff' }));

  let lonC = 0, latC = 0;
  const update = time => {
    lonC = 2.2 * Math.sin(time * 0.22);
    latC = 0.35 * Math.sin(time * 0.37);
    const hw = 0.38, hh = 0.24, ring = [];
    const local = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let e = 0; e < 4; e++) {
      const [ax, ay] = local[e], [bx, by] = local[(e + 1) % 4];
      for (let k = 0; k < K; k++) { const q = k / K; ring.push([lonC + (ax + (bx - ax) * q) * hw, latC + (ay + (by - ay) * q) * hh]); }
    }
    ring.push(ring[0]);
    const sPts = ring.map(([lo, la]) => onSphere(lo, la)), pPts = ring.map(([lo, la]) => onPlane(lo, la));
    setPoints(boxS, sPts);
    setPoints(boxP, pPts);
    const cornerIdx = [0, K, 2 * K, 3 * K];
    const r = [];
    for (let k = 0; k < 20; k++) r.push(C, sPts[Math.floor((k / 20) * 4 * K)]);
    setPoints(rays, r);
    setPoints(links, cornerIdx.flatMap(i => [sPts[i], pPts[i]]));
    const sw = [];
    for (let k = 0; k < 32; k++) { const lo = time * 0.8 + (k / 32) * 0.9; const la = -1.2 + (k / 32) * 2.4; sw.push(C, onSphere(lo, la)); }
    setPoints(sweep, sw);
    const mlon = lonC + hw * 0.6 * Math.cos(time * 1.3), mlat = latC + hh * 0.6 * Math.sin(time * 1.3);
    setPoints(marker, [onSphere(mlon, mlat), onPlane(mlon, mlat)]);
  };
  root.visible = false;
  const deg = v => Math.round((v * 180) / Math.PI);
  return { root, update, readout: () => `box centre  longitude ${deg(lonC)}°  latitude ${deg(latC)}°  ·  one region, two projections` };
}
