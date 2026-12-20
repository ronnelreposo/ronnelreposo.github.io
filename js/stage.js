import * as THREE from 'three';

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Renders only while the element is on screen, so several scenes on one page stay cheap.
export function createStage(el, camera, onFrame) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  let last = 0;
  let raf = 0;

  const resize = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(el);
  resize();

  const frame = () => {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    onFrame(dt);
    renderer.render(scene, camera);
  };
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !raf) { last = performance.now(); frame(); }
    else if (!entry.isIntersecting && raf) { cancelAnimationFrame(raf); raf = 0; }
  }, { rootMargin: '100px' }).observe(el);

  return { renderer, scene };
}

const SANS = 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

// Mono labels read as diagram callouts; sans labels as names.
export function textSprite(text, { color = '#eef3f8', px = 56, height = 0.4, weight = 600, mono = false } = {}) {
  const lines = String(mono ? String(text).toUpperCase() : text).split('\n');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = `${weight} ${px}px ${mono ? MONO : SANS}`;
  const spacing = mono ? `${Math.round(px * 0.1)}px` : '0px';
  ctx.font = font;
  ctx.letterSpacing = spacing;
  const width = Math.ceil(Math.max(...lines.map(l => ctx.measureText(l).width))) + 16;
  const lineH = Math.round(px * 1.25);
  canvas.width = width;
  canvas.height = lineH * lines.length + 8;
  ctx.font = font;
  ctx.letterSpacing = spacing;
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, 8, 4 + i * lineH));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false }));
  const h = height * lines.length;
  sprite.scale.set(h * canvas.width / canvas.height, h, 1);
  sprite.renderOrder = 10;
  return sprite;
}

export const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));
