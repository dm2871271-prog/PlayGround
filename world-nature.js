// Vegetation, village props, boats, landmarks-in-the-round and map labels.
import * as THREE from './vendor/three.module.js';
import { heightAt, mulberry32 } from './map.js';
import { makeInstanced, item, makeCanvasTexture, labelSprite, TAU } from './gfx-utils.js';

function palmCrownGeometry() {
  const pos = [], idx = [];
  const fronds = 9;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * TAU + (f % 2) * 0.16;
    const len = 1.75 + (f % 3) * 0.22, droop = -0.55 - (f % 2) * 0.18;
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    const segs = 3; const base = pos.length / 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, r = len * t, w = 0.34 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) + 0.03;
      const y = 0.16 + 0.32 * Math.sin(t * Math.PI) + droop * t * t;
      pos.push(dx * r + px * w, y, dz * r + pz * w, dx * r - px * w, y, dz * r - pz * w);
      if (s < segs) { const b = base + s * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function buildVegetation(group, world) {
  const rng = mulberry32((world.seed ^ 0x7ee5) >>> 0);
  const greens = ['#3f6b45', '#4f7b48', '#5e8a4d', '#47744c', '#6d9455', '#3a6242', '#577f43'];
  const flowerCols = ['#e08a45', '#de6b52', '#e8b84e', '#d9667a'];
  const allTrees = world.trees.concat(world.props.filter((p) => p.type === 'shadeTree').map((p) => ({ x: p.x, z: p.z, s: p.s, kind: 'shade', rot: p.rot, y: heightAt(p.x, p.z) })));
  // flowering trees around villages for colour
  for (const [x, z] of [[-9, 39], [29, 34], [38, 49], [7, 55], [-25, 63], [52, 41], [-48, 52], [61, 61], [-16, -58], [14, -27], [107, 20], [-57, -47]]) {
    if (world.waterDist(x, z) < 1.4) continue;
    let ok = true; for (const c of world.colliders) if (Math.abs(x - c.x) < c.hw + 2.2 && Math.abs(z - c.z) < c.hd + 2.2) { ok = false; break; }
    if (ok) allTrees.push({ x, z, s: 0.95 + rng() * 0.3, kind: 'flower', rot: rng() * TAU, y: heightAt(x, z) });
  }

  const trunkItems = [], crownItems = [], palmTrunkItems = [], palmCrownItems = [], rootItems = [];
  for (const t of allTrees) {
    const s = t.s, base = t.y ?? heightAt(t.x, t.z);
    if (t.kind === 'palm') {
      const rz = (rng() < 0.5 ? -1 : 1) * (0.08 + rng() * 0.13), rx = (rng() - 0.5) * 0.1;
      const h = (3.0 + rng() * 0.6) * s;
      palmTrunkItems.push(item(t.x, base, t.z, 0.58 * s, h, 0.58 * s, 0, rng() < 0.5 ? '#94724f' : '#866645', rx, rz));
      const topX = t.x - Math.sin(rz) * h, topZ = t.z + Math.sin(rx) * h, topY = base + Math.cos(rz) * h * 0.98;
      palmCrownItems.push(item(topX, topY, topZ, s * 1.08, s * 1.08, s * 1.08, rng() * TAU, '#4f8a49'));
      // a second smaller crown layer
      palmCrownItems.push(item(topX, topY - 0.12 * s, topZ, s * 0.72, s * 0.8, s * 0.72, rng() * TAU, '#6a9d52'));
      continue;
    }
    const trunkH = t.kind === 'shade' ? 3.0 * s : t.kind === 'mangrove' ? 1.5 * s : 2.3 * s;
    const trunkW = t.kind === 'shade' ? 1.7 * s : t.kind === 'banyan' ? 1.35 * s : t.kind === 'mangrove' ? 0.95 * s : 1.0 * s;
    trunkItems.push(item(t.x, base, t.z, trunkW, trunkH, trunkW, t.rot || 0, t.kind === 'mangrove' ? '#604b39' : '#6b5037'));
    if (t.kind === 'mangrove') {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU + rng() * 0.5, lean = 0.55 + rng() * 0.25;
        rootItems.push(item(t.x + Math.cos(a) * 0.16 * s, base + 0.02, t.z + Math.sin(a) * 0.16 * s, 0.95 * s, (1.05 + rng() * 0.4) * s, 0.95 * s, 0, '#5c4534', lean * Math.sin(a), -lean * Math.cos(a)));
      }
      const cy = base + 1.55 * s;
      crownItems.push(item(t.x, cy + 0.15 * s, t.z, 1.75 * s, 0.95 * s, 1.75 * s, rng() * TAU, ['#356044', '#3f6c4a', '#2f523b'][Math.floor(rng() * 3)]));
      for (const [ox, oz] of [[1.1, 0.3], [-0.9, 0.7], [0.1, -1.0]]) {
        crownItems.push(item(t.x + ox * s, cy - 0.08 * s + rng() * 0.2 * s, t.z + oz * s, 1.15 * s, 0.78 * s, 1.15 * s, rng() * TAU, ['#3a684a', '#336047', '#467556'][Math.floor(rng() * 3)]));
      }
      continue;
    }
    if (t.kind === 'shade' || t.kind === 'banyan') {
      const cy = base + trunkH + 0.65 * s, col = greens[Math.floor(rng() * greens.length)];
      const rad = t.kind === 'shade' ? 2.35 : 1.95;
      crownItems.push(item(t.x, cy, t.z, rad * s, rad * 0.82 * s, rad * s, rng() * TAU, col));
      for (let k = 0; k < 4; k++) {
        const a = k * 1.57 + rng() * 0.5;
        crownItems.push(item(t.x + Math.cos(a) * rad * 0.62 * s, cy - 0.55 * s + rng() * 0.35 * s, t.z + Math.sin(a) * rad * 0.62 * s, rad * 0.66 * s, rad * 0.56 * s, rad * 0.66 * s, rng() * TAU, greens[Math.floor(rng() * greens.length)]));
      }
      continue;
    }
    const col = t.kind === 'flower' ? flowerCols[Math.floor(rng() * flowerCols.length)] : greens[Math.floor(rng() * greens.length)];
    const cy = base + trunkH + 0.55 * s, rad = (t.kind === 'flower' ? 1.35 : 1.5) * s;
    crownItems.push(item(t.x, cy, t.z, rad, rad * 1.02, rad, rng() * TAU, col));
    for (let k = 0; k < 2; k++) {
      const a = rng() * TAU;
      crownItems.push(item(t.x + Math.cos(a) * rad * 0.55, cy + (rng() - 0.35) * 0.6 * s, t.z + Math.sin(a) * rad * 0.55, rad * 0.68, rad * 0.68, rad * 0.68, rng() * TAU, t.kind === 'flower' ? col : greens[Math.floor(rng() * greens.length)]));
    }
  }

  const unitTrunk = new THREE.CylinderGeometry(0.15, 0.26, 1, 6); unitTrunk.translate(0, 0.5, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
  const crownGeo = new THREE.IcosahedronGeometry(1, 1);
  const crownMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, flatShading: true });
  group.add(makeInstanced(unitTrunk, trunkMat, trunkItems, { castShadow: true, receiveShadow: true }));
  group.add(makeInstanced(crownGeo, crownMat, crownItems, { castShadow: true, receiveShadow: false }));

  const palmTrunkGeo = new THREE.CylinderGeometry(0.17, 0.26, 1, 7); palmTrunkGeo.translate(0, 0.5, 0);
  group.add(makeInstanced(palmTrunkGeo, trunkMat, palmTrunkItems, { castShadow: true, receiveShadow: true }));
  const palmMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, side: THREE.DoubleSide });
  group.add(makeInstanced(palmCrownGeometry(), palmMat, palmCrownItems, { castShadow: true, receiveShadow: false }));

  if (rootItems.length) {
    const rootGeo = new THREE.CylinderGeometry(0.05, 0.17, 1, 5); rootGeo.translate(0, 0.5, 0);
    group.add(makeInstanced(rootGeo, trunkMat, rootItems, { castShadow: false, receiveShadow: false }));
  }

  // Tea gardens: dense rows of clipped tea bushes following the hill contours
  const teaGeo = new THREE.SphereGeometry(1, 7, 4);
  const teaMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true });
  const teaCols = ['#5f8f3e', '#6fa044', '#507e37', '#79a84a'];
  const teaItems = world.bushes.map((b) => item(b.x, b.y, b.z, 0.86 * b.s, 0.6 * b.s, 0.86 * b.s, 0, teaCols[b.c % teaCols.length]));
  if (teaItems.length) group.add(makeInstanced(teaGeo, teaMat, teaItems, { castShadow: true, receiveShadow: true }));
}

function textBoard(text, bg, w = 512, h = 128) {
  return makeCanvasTexture(w, h, (ctx) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(35,30,18,0.85)'; ctx.lineWidth = 10; ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.fillStyle = '#28301f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let size = 54; ctx.font = `800 ${size}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
    while (ctx.measureText(text).width > w - 52 && size > 22) { size -= 3; ctx.font = `800 ${size}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`; }
    ctx.fillText(text, w / 2, h / 2 + 2);
  }, { aniso: 8 });
}

export function buildProps(group, world, track) {
  const wood = new THREE.MeshStandardMaterial({ color: '#6f553a', roughness: 0.92 });
  const woodDark = new THREE.MeshStandardMaterial({ color: '#4d3a29', roughness: 0.92 });
  const iron = new THREE.MeshStandardMaterial({ color: '#333b39', roughness: 0.55, metalness: 0.45 });
  const white = new THREE.MeshStandardMaterial({ color: '#efe8d6', roughness: 0.82 });
  const cream = new THREE.MeshStandardMaterial({ color: '#e9dcc1', roughness: 0.85 });
  const matCache = {};
  const cm = (c) => matCache[c] || (matCache[c] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 }));
  const add = (parent, mesh, cast = true) => { mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const bx = (parent, w, h, d, mat, x, y, z, cast = true, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); return add(parent, m, cast); };
  const cy = (parent, rt, rb, h, seg, mat, x, y, z, cast = true) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); return add(parent, m, cast); };

  // ---------- boats (animated) ----------
  for (const p of world.props.filter((q) => q.type === 'boat')) {
    const g = new THREE.Group(); const baseY = 0.17;
    g.position.set(p.x, baseY, p.z); g.rotation.y = p.rot; group.add(g);
    const hullMat = cm(p.color);
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 2.2, 4, 10), hullMat);
    hull.rotation.x = Math.PI / 2; hull.scale.z = 0.48; hull.position.y = 0.33; add(g, hull);
    bx(g, 0.8, 0.08, 2.3, wood, 0, 0.56, 0, false);
    for (const z of [-0.6, 0.15, 0.85]) bx(g, 1.1, 0.08, 0.26, woodDark, 0, 0.72, z);
    cy(g, 0.045, 0.06, 2.7, 6, woodDark, 0, 1.7, -0.25);
    const sailShape = new THREE.Shape(); sailShape.moveTo(0, 0); sailShape.lineTo(1.5, 0.15); sailShape.lineTo(0.35, 1.85); sailShape.closePath();
    const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), new THREE.MeshStandardMaterial({ color: '#f1e3c2', roughness: 0.9, side: THREE.DoubleSide }));
    sail.position.set(0.04, 1.05, -0.25); sail.rotation.y = -Math.PI / 2; sail.castShadow = true; g.add(sail);
    track.boats.push({ obj: g, baseY, phase: p.x * 0.37 + p.z * 0.11, rot: p.rot });
  }

  // ---------- signs ----------
  for (const p of world.props.filter((q) => q.type === 'sign')) {
    const g = new THREE.Group(); const base = heightAt(p.x, p.z) + 0.04; g.position.set(p.x, base, p.z); g.rotation.y = p.rot; group.add(g);
    cy(g, 0.09, 0.11, 2.5, 6, wood, -1.7, 1.25, 0); cy(g, 0.09, 0.11, 2.5, 6, wood, 1.7, 1.25, 0);
    bx(g, 4.7, 1.18, 0.14, woodDark, 0, 2.42, 0);
    const tex = textBoard(p.text, p.color || '#e9dfbf');
    const face = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.08), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
    face.position.set(0, 2.42, 0.075); g.add(face);
    const back = face.clone(); back.rotation.y = Math.PI; back.position.z = -0.075; g.add(back);
  }

  // ---------- umbrellas & towels ----------
  const towelCols = ['#f3ead6', '#e9d38a', '#f2b6a2', '#a8d2cc', '#ffffff'];
  for (const p of world.props.filter((q) => q.type === 'umbrella')) {
    const g = new THREE.Group(); g.position.set(p.x, heightAt(p.x, p.z) + 0.05, p.z); g.rotation.y = p.rot; group.add(g);
    cy(g, 0.045, 0.055, 2.35, 6, white, 0, 1.18, 0);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.55, 8), cm(p.color)); canopy.position.y = 2.35; add(g, canopy);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), cream); knob.position.y = 2.66; g.add(knob);
    bx(g, 0.9, 0.04, 1.8, cm(towelCols[Math.floor(p.x * 7) % towelCols.length]), 0.95, 0.03, 0.35, false, 0, 0.22, 0);
  }

  // ---------- rickshaws ----------
  for (const p of world.props.filter((q) => q.type === 'rickshaw')) {
    const g = new THREE.Group(); g.position.set(p.x, heightAt(p.x, p.z) + 0.1, p.z); g.rotation.y = p.rot; group.add(g);
    const hood = cm(p.color);
    for (const [x, z] of [[-0.62, 0.35], [0.62, 0.35], [0, -0.72]]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.09, 14), iron); wheel.rotation.z = Math.PI / 2; wheel.position.set(x, 0.44, z); add(g, wheel);
    }
    bx(g, 0.95, 0.5, 0.85, hood, 0, 0.86, 0.32);
    bx(g, 1.02, 0.7, 0.14, hood, 0, 1.22, 0.72);
    bx(g, 1.15, 0.12, 1.28, cm('#d8b45e'), 0, 1.78, 0.3);
    for (const x of [-0.57, 0.57]) bx(g, 0.08, 0.55, 0.95, hood, x, 1.48, 0.4);
    bx(g, 0.12, 0.12, 1.2, woodDark, 0, 0.78, -0.25);
    bx(g, 0.64, 0.07, 0.07, iron, 0, 1.16, -0.78);
    bx(g, 0.09, 0.42, 0.09, iron, 0, 0.96, -0.74);
    bx(g, 0.5, 0.08, 0.46, cm('#f0e1c5'), -0.68, 0.77 + 0.3, 0.32, false, 0, 0, 0.9);
  }

  // ---------- haystacks ----------
  for (const p of world.props.filter((q) => q.type === 'haystack')) {
    const s = p.s; const g = new THREE.Group(); g.position.set(p.x, heightAt(p.x, p.z) + 0.1, p.z); group.add(g);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.78 * s, 0.92 * s, 0.7 * s, 9), cm('#c99c46')); base.position.y = 0.35 * s; add(g, base);
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.95 * s, 1.5 * s, 9), cm('#d8b055')); top.position.y = 1.38 * s; add(g, top);
    cy(g, 0.05, 0.07, 0.7 * s, 6, woodDark, 0, 2.35 * s, 0);
  }

  // ---------- lifeguard towers ----------
  for (const p of world.props.filter((q) => q.type === 'lifeguard')) {
    const g = new THREE.Group(); g.position.set(p.x, 0.06, p.z); g.rotation.y = p.rot; group.add(g);
    for (const sx of [-0.72, 0.72]) for (const sz of [-0.72, 0.72]) bx(g, 0.13, 1.7, 0.13, white, sx, 0.85, sz);
    bx(g, 1.9, 0.14, 1.9, cm('#e3c58c'), 0, 1.74, 0);
    bx(g, 1.6, 0.72, 0.1, white, 0, 2.2, 0.78, false);
    for (const sx of [-0.8, 0.8]) bx(g, 0.1, 0.06, 1.75, white, sx, 2.34, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.95, 4), cm('#cf5ad0'.replace('5ad0', '5848'))); roof.position.y = 3.35; roof.rotation.y = Math.PI / 4; add(g, roof);
    cy(g, 0.035, 0.04, 1.6, 6, iron, 0.9, 3.2, -0.8);
    const flag = bx(g, 0.62, 0.38, 0.03, cm('#e34b3c'), 1.22, 3.75, -0.8, false);
  }

  // ---------- ghats (river steps) ----------
  for (const p of world.props.filter((q) => q.type === 'ghat')) {
    const g = new THREE.Group(); g.position.set(p.x, 0.06, p.z); g.rotation.y = p.rot; group.add(g);
    const stone = cm('#bcae91');
    for (let i = 0; i < 3; i++) bx(g, 3.2, 0.16, 0.75, stone, 0, 0.14 - i * 0.07, -i * 0.72, false);
    for (const sx of [-1.45, 1.45]) { bx(g, 0.2, 1.5, 0.2, wood, sx, 1.25, 0.35); const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), new THREE.MeshStandardMaterial({ color: '#ffe3a1', emissive: '#ffcf6e', emissiveIntensity: 1.2 })); lamp.position.set(sx, 2.12, 0.35); g.add(lamp); }
  }

  // ---------- lighthouse (Cox's Bazar) ----------
  for (const p of world.props.filter((q) => q.type === 'lighthouse')) {
    const g = new THREE.Group(); g.position.set(p.x, heightAt(p.x, p.z), p.z); group.add(g);
    const red = cm('#c9473f');
    cy(g, 2.05, 2.35, 1.2, 18, cm('#b8ad98'), 0, 0.6, 0);
    cy(g, 1.78, 2.05, 3.6, 18, white, 0, 3.0, 0);
    cy(g, 1.53, 1.78, 3.2, 18, red, 0, 6.4, 0);
    cy(g, 1.3, 1.53, 3.0, 18, white, 0, 9.5, 0);
    cy(g, 1.08, 1.3, 2.4, 18, red, 0, 12.2, 0);
    cy(g, 1.7, 1.55, 0.3, 18, cream, 0, 13.55, 0);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(1.58, 0.045, 6, 24), iron); rail.rotation.x = Math.PI / 2; rail.position.y = 14.25; g.add(rail);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; cy(g, 0.035, 0.035, 0.62, 5, iron, Math.cos(a) * 1.58, 13.95, Math.sin(a) * 1.58, false); }
    const glass = new THREE.MeshStandardMaterial({ color: '#fff0b0', emissive: '#ffd469', emissiveIntensity: 1.6, roughness: 0.2, transparent: true, opacity: 0.92 });
    cy(g, 1.0, 1.0, 1.75, 14, glass, 0, 14.65, 0);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; cy(g, 0.055, 0.055, 1.8, 5, iron, Math.cos(a) * 1.03, 14.65, Math.sin(a) * 1.03, false); }
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.4, 1.35, 16), red); cap.position.y = 16.2; add(g, cap);
    cy(g, 0.03, 0.07, 1.1, 6, iron, 0, 17.35, 0);
    for (const y of [4.8, 8.0, 11.0]) { bx(g, 1.1, 1.5, 0.16, cm('#2f4c4d'), 0, y, 2.0 - (y - 4.8) * 0.065, false); }
    // soft beacon glow sprite
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#ffe6a0', transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.position.set(0, 14.65, 0); glow.scale.set(8, 8, 1); g.add(glow);
  }

  // ---------- Sundarbans watchtower ----------
  for (const p of world.props.filter((q) => q.type === 'watchtower')) {
    const g = new THREE.Group(); const base = heightAt(p.x, p.z); g.position.set(p.x, base, p.z); g.rotation.y = p.rot; group.add(g);
    const beam = (a, b, th, mat) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b); const m = new THREE.Mesh(new THREE.BoxGeometry(th, th, A.distanceTo(B)), mat); m.position.copy(A).lerp(B, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), B.clone().sub(A).normalize()); add(g, m); };
    for (const sx of [-1.35, 1.35]) for (const sz of [-1.35, 1.35]) {
      beam([sx * 1.15, 0, sz * 1.15], [sx, 4.9, sz], 0.26, wood);
      beam([sx, 4.9, sz], [sx * 0.92, 7.3, sz * 0.92], 0.2, woodDark);
    }
    bx(g, 3.5, 0.28, 3.5, cm('#94714a'), 0, 5.02, 0);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2; const nx = Math.sin(a), nz = Math.cos(a);
      const rail = bx(g, i % 2 ? 3.1 : 0.14, 0.12, i % 2 ? 0.14 : 3.1, woodDark, nx * 1.55, 5.85, nz * 1.55);
      for (let k = -1; k <= 1; k++) cy(g, 0.055, 0.055, 1.05, 6, woodDark, nx * 1.62 + (i % 2 ? k * 1.3 : 0), 5.6, nz * 1.62 + (i % 2 ? 0 : k * 1.3));
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 1.5, 4), cm('#8a7b63')); roof.position.y = 7.85; roof.rotation.y = Math.PI / 4; roof.scale.set(1.1, 1, 1.1); add(g, roof);
    cy(g, 0.03, 0.04, 0.7, 6, iron, 0, 8.9, 0);
    for (const sx of [-0.28, 0.28]) beam([sx * 1.3 + 0.9, 0, 2.1], [sx + 0.9, 5.0, 1.75], 0.07, woodDark);
    for (let i = 0; i < 8; i++) bx(g, 0.8, 0.06, 0.08, woodDark, 0.9, 0.65 + i * 0.58, 2.03 - i * 0.045, false);
    // a little viewing telescope
    cy(g, 0.07, 0.09, 0.9, 6, iron, -0.9, 5.6, -0.9);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.7, 8), iron); scope.rotation.x = Math.PI / 2 - 0.25; scope.position.set(-0.9, 6.18, -1.1); add(g, scope);
  }
}

export function buildLabels(group, world) {
  const g = new THREE.Group(); g.name = 'labels'; group.add(g);
  const heights = { dhaka: 21, sylhet: 16, sundarbans: 12.5, coxs: 14.5, padma: 7.5 };
  const sprites = [];
  for (const l of world.landmarks) {
    const spr = labelSprite({ label: l.label, sub: l.sub, color: l.color, width: 512, height: 150 });
    spr.position.set(l.x, heights[l.key] || 14, l.z);
    const w = l.key === 'padma' ? 12.5 : 19; const h = w * (150 / 512);
    spr.scale.set(w, h, 1);
    spr.material.opacity = 0.96;
    g.add(spr); sprites.push({ spr, baseY: spr.position.y, phase: l.x * 0.05 });
  }
  // soft beacon columns of light under each label
  for (const l of world.landmarks) {
    if (l.key === 'padma') continue;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 9, 6), new THREE.MeshBasicMaterial({ color: l.color, transparent: true, opacity: 0.42, depthWrite: false }));
    col.position.set(l.x, (heights[l.key] || 14) - 9, l.z); g.add(col);
  }
  return { group: g, tick(time) { for (const s of sprites) s.spr.position.y = s.baseY + Math.sin(time * 0.9 + s.phase) * 0.28; } };
}
