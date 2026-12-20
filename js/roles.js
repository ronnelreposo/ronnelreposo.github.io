import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, textSprite, damp, reducedMotion } from './stage.js';

const ROLES = [
  { name: 'Front end', color: 0x5ab0ff, dir: [-1, 0.55, 0.35] },
  { name: 'Back end', color: 0x6fe0a0, dir: [1, 0.55, -0.35] },
  { name: 'Technical lead', color: 0xf5b35c, dir: [0.35, -0.75, 0.9] },
  { name: 'Operations', color: 0xe879c6, dir: [-0.35, -0.75, -0.9] },
];

export function initRoles(el, legend) {
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 1.2, 9.5);
  let t = 0;
  const motion = reducedMotion ? 0 : 1;
  const { renderer, scene } = createStage(el, camera, dt => {
    t += dt * motion;
    group.rotation.y += dt * 0.12 * motion;
    spheres.forEach((m, i) => {
      const on = hovered === i;
      m.material.opacity = damp(m.material.opacity, on ? 0.42 : hovered === -1 ? 0.2 : 0.08, 8, dt);
      const s = damp(m.scale.x, on ? 1.08 : 1, 8, dt);
      m.scale.setScalar(s);
      rims[i].material.opacity = damp(rims[i].material.opacity, on ? 0.9 : 0.35, 8, dt);
    });
    core.rotation.x += dt * 0.6 * motion; core.rotation.y += dt * 0.9 * motion;
    core.scale.setScalar(1 + Math.sin(t * 2.2) * 0.08);
    flows.forEach(f => {
      f.p += dt * f.speed * motion;
      const a = f.p % 1, from = f.from, to = f.to;
      const pos = from.clone().lerp(to, 0.5 - 0.5 * Math.cos(a * Math.PI * 2));
      pos.addScaledVector(f.lift, Math.sin(a * Math.PI * 2) * 0.6);
      sparks.setXYZ(f.i, pos.x, pos.y, pos.z);
    });
    sparks.needsUpdate = true;
    controls.update();
  });

  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(3, 5, 6);
  scene.add(key);

  const group = new THREE.Group();
  scene.add(group);

  const spheres = [], rims = [], centres = [];
  ROLES.forEach(r => {
    const centre = new THREE.Vector3(...r.dir).normalize().multiplyScalar(1.15);
    centres.push(centre);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.7, 64, 48),
      new THREE.MeshPhysicalMaterial({ color: r.color, transparent: true, opacity: 0.2, roughness: 0.25, metalness: 0, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }),
    );
    mesh.position.copy(centre);
    group.add(mesh);
    spheres.push(mesh);
    const rim = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.7, 2)),
      new THREE.LineBasicMaterial({ color: r.color, transparent: true, opacity: 0.35 }),
    );
    rim.position.copy(centre);
    group.add(rim);
    rims.push(rim);
    const label = textSprite(r.name, { color: '#' + r.color.toString(16).padStart(6, '0'), height: 0.36 });
    label.position.copy(centre).multiplyScalar(2.45);
    group.add(label);
  });

  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9fe8ff, emissiveIntensity: 1.2, flatShading: true }),
  );
  group.add(core);
  const coreLabel = textSprite('End to end', { height: 0.3 });
  coreLabel.position.set(0, -0.62, 0);
  group.add(coreLabel);

  // Sparks travel between roles: the work keeps crossing the boundaries.
  const flows = [];
  const N = 90;
  const sparkGeo = new THREE.BufferGeometry();
  const sparks = new THREE.BufferAttribute(new Float32Array(N * 3), 3);
  sparkGeo.setAttribute('position', sparks);
  for (let i = 0; i < N; i++) {
    const a = i % 4, b = (a + 1 + (i % 3)) % 4;
    flows.push({ i, from: centres[a], to: centres[b], p: Math.random(), speed: 0.08 + Math.random() * 0.12,
      lift: new THREE.Vector3().randomDirection() });
  }
  group.add(new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xbfefff, size: 0.06, transparent: true, opacity: 0.85, depthWrite: false })));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.4;

  let hovered = -1;
  const items = [...legend.querySelectorAll('li')];
  const setHover = i => {
    hovered = i;
    items.forEach((li, k) => li.classList.toggle('active', k === i));
  };
  items.forEach((li, i) => {
    li.tabIndex = 0;
    li.addEventListener('pointerenter', () => setHover(i));
    li.addEventListener('pointerleave', () => setHover(-1));
    li.addEventListener('focus', () => setHover(i));
    li.addEventListener('blur', () => setHover(-1));
  });
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  renderer.domElement.addEventListener('pointermove', e => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(spheres, false)[0];
    setHover(hit ? spheres.indexOf(hit.object) : -1);
  });
  renderer.domElement.addEventListener('pointerleave', () => setHover(-1));
}
