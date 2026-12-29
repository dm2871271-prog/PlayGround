// Shared procedural art helpers for FREEFIRE BANGLADESH.
import * as THREE from './vendor/three.module.js';
import { mulberry32 } from './map.js';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const dummy = new THREE.Object3D();
export const tmpColor = new THREE.Color();

export function rngFrom(seed) { return mulberry32(seed >>> 0); }

export function makeCanvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(opts.repeat[0], opts.repeat[1]); }
  tex.anisotropy = opts.aniso || 4;
  return tex;
}

export function grassTexture() {
  return makeCanvasTexture(1024, 1024, (ctx, w, h) => {
    const rng = rngFrom(1337);
    ctx.fillStyle = '#7e995d'; ctx.fillRect(0, 0, w, h);
    const cols = ['#88a466', '#75915a', '#6c8a54', '#93a86a', '#a39f6d', '#809c66', '#627f50', '#9aa871'];
    for (let i = 0; i < 2600; i++) {
      ctx.globalAlpha = 0.08 + rng() * 0.13;
      ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
      ctx.beginPath(); ctx.ellipse(rng() * w, rng() * h, 5 + rng() * 28, 3 + rng() * 14, rng() * 3.14, 0, TAU); ctx.fill();
    }
    for (let i = 0; i < 1800; i++) {
      ctx.globalAlpha = 0.10 + rng() * 0.12;
      ctx.fillStyle = rng() < 0.8 ? '#b9c885' : '#e9dc8f';
      ctx.fillRect(rng() * w, rng() * h, 1.5 + rng() * 2, 1.5 + rng() * 4);
    }
    ctx.globalAlpha = 1;
  }, { aniso: 8 });
}

export function waterTexture() {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const rng = rngFrom(4242);
    ctx.fillStyle = '#9fd0d0'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 110; i++) {
      const y = rng() * h, x = rng() * w, len = 12 + rng() * 42;
      ctx.strokeStyle = rng() < 0.55 ? 'rgba(232,252,250,0.42)' : 'rgba(50,124,148,0.25)';
      ctx.lineWidth = 1 + rng() * 2.4; ctx.beginPath(); ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + len * 0.35, y - 3 - rng() * 4, x + len * 0.65, y + 3 + rng() * 4, x + len, y);
      ctx.stroke();
      if (x + len > w) { ctx.beginPath(); ctx.moveTo(x - w, y); ctx.bezierCurveTo(x - w + len * 0.35, y - 4, x - w + len * 0.65, y + 4, x - w + len, y); ctx.stroke(); }
    }
  }, { repeat: [1, 1], aniso: 4 });
}

export function stripeTexture(colors, rows = 10) {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    const rng = rngFrom(colors[0].length * 977 + rows);
    ctx.fillStyle = colors[0]; ctx.fillRect(0, 0, w, h);
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = colors[1 + (r % (colors.length - 1))];
      ctx.globalAlpha = 0.55 + rng() * 0.25;
      ctx.fillRect(0, r * rh + rh * 0.28, w, rh * 0.42);
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = colors[0];
      for (let x = 3; x < w; x += 8) ctx.fillRect(x + (r % 2) * 3, r * rh + rh * 0.12, 2.4, rh * 0.7);
    }
    ctx.globalAlpha = 1;
  }, { repeat: [2, 2], aniso: 4 });
}

// Instanced mesh from a list of { matrix, color } descriptors.
export function makeInstanced(geometry, material, items, opts = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  mesh.count = items.length;
  for (let i = 0; i < items.length; i++) {
    mesh.setMatrixAt(i, items[i].matrix);
    if (items[i].color !== undefined) mesh.setColorAt(i, tmpColor.set(items[i].color));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = !!opts.castShadow; mesh.receiveShadow = !!opts.receiveShadow;
  mesh.frustumCulled = false;
  return mesh;
}

export function item(x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, color, rx = 0, rz = 0) {
  dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
  return { matrix: dummy.matrix.clone(), color };
}

// Flat ribbon following an array of [x,z] samples. Returns geometry lying at height y.
export function ribbonGeometry(samples, halfWidth, y = 0, cols = 1, colorFn = null) {
  const n = samples.length;
  const positions = [], uvs = [], colors = [], indices = [];
  const col = new THREE.Color();
  let dist = 0;
  for (let i = 0; i < n; i++) {
    const [x, z] = samples[i];
    const prev = samples[Math.max(0, i - 1)], next = samples[Math.min(n - 1, i + 1)];
    let tx = next[0] - prev[0], tz = next[1] - prev[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = -tz, nz = tx;
    if (i > 0) dist += Math.hypot(x - samples[i - 1][0], z - samples[i - 1][1]);
    for (let c = 0; c <= cols; c++) {
      const t = c / cols; const off = (t - 0.5) * 2 * halfWidth;
      positions.push(x + nx * off, y, z + nz * off);
      uvs.push(dist / (halfWidth * 4), t);
      if (colorFn) { colorFn(t, col); colors.push(col.r, col.g, col.b); }
    }
  }
  for (let i = 0; i < n - 1; i++) for (let c = 0; c < cols; c++) {
    const a = i * (cols + 1) + c, b = a + 1, d = a + (cols + 1), e = d + 1;
    indices.push(a, d, b, b, d, e);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colorFn) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices); geo.computeVertexNormals();
  return geo;
}

// Triangular-prism gable roof, base at y=0, ridge along X, 1x1x1 footprint.
export function gableGeometry() {
  const p = [
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 1, 0, -0.5, 0, -0.5, 0.5, 1, 0,
    0.5, 0, 0.5, -0.5, 0, 0.5, -0.5, 1, 0, 0.5, 0, 0.5, -0.5, 1, 0,
    -0.5, 0, 0.5, -0.5, 0, -0.5, -0.5, 1, 0,
    0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 1, 0,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

// Text label sprite (used for map markers and name plates).
export function makeLabelSprite(text, sub, color = '#d8ff3e', accent = '#e9ecd9') {
  return makeCanvasTexture; // placeholder replaced below (keeps tree-shaking harmless)
}

export function labelSprite({ label, sub, color = '#d8ff3e', width = 512, height = 150, font = 900, align = 'left', bg = 'rgba(10,16,11,0.72)' }) {
  const tex = makeCanvasTexture(width, height, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    if (bg) {
      ctx.fillStyle = bg;
      const r = 18; ctx.beginPath(); ctx.roundRect(6, 10, w - 12, h - 20, r); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(22, 34, 10, h - 68, 4); ctx.fill();
    const x = 48;
    ctx.textBaseline = 'middle';
    const size = Math.floor((h - 46) * 0.48);
    ctx.font = `900 ${size}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
    ctx.fillStyle = '#f6f4e9';
    ctx.fillText(label, x, sub ? h * 0.40 : h * 0.52);
    if (sub) {
      ctx.font = `700 ${Math.floor(size * 0.42)}px "DM Sans", Arial, sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(sub, x + 2, h * 0.74);
    }
  }, { aniso: 8 });
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const spr = new THREE.Sprite(mat); spr.renderOrder = 20;
  return spr;
}
