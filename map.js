// FREEFIRE BANGLADESH — shared world definition (server + client).
// The delta is generated deterministically from a seed so the authoritative server
// and every client agree on buildings, bridges, cover, vehicles and terrain height.
export const WORLD_SEED = 20261229;
export const MAP_HALF = 128;
export const BOUNDARY = 116;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const V = (x, z) => [x, z];
const RIVERS = [
  { name: 'Padma', width: 10.8, pts: [[-138, -33], [-106, -26], [-72, -18], [-46, -12], [-20, -6], [8, 3], [34, 12], [64, 15], [98, 14], [138, 22]] },
  { name: 'Jamuna', width: 6.4, pts: [[16, -138], [10, -100], [3, -66], [-3, -34], [-2, -16], [3, -5]] },
  { name: 'Meghna', width: 5.6, pts: [[28, 10], [33, 34], [25, 62], [38, 92], [34, 138]] },
  { name: 'Rupsha', width: 4.2, pts: [[-138, 55], [-108, 46], [-88, 52], [-69, 60], [-47, 70], [-25, 80], [-8, 102], [-18, 138]] },
  { name: 'Shitalakshya', width: 3.4, pts: [[-108, 46], [-98, 70], [-104, 96], [-88, 138]] },
];

export const ROADS = [
  { w: 1.9, pts: [[-104, -50], [-84, -55], [-62, -52], [-54, -38], [-48, -25], [-45, -13], [-44, 2], [-34, 22], [-20, 42], [-15, 57]] },
  { w: 1.8, pts: [[-62, -52], [-34, -48], [-8, -45], [18, -52], [22, -28], [26, -10], [30, 10], [28, 28], [15, 44], [-5, 49]] },
  { w: 1.8, pts: [[18, -52], [44, -50], [66, -52], [70, -30], [74, -8], [78, 14], [76, 32], [68, 48], [72, 62], [82, 72]] },
  { w: 1.6, pts: [[-112, -76], [-86, -62], [-62, -52], [-28, -44], [0, -38], [18, -52], [48, -64], [66, -52], [98, -62], [116, -76]] },
  { w: 1.6, pts: [[-106, 78], [-84, 66], [-62, 55], [-34, 45], [-18, 44], [15, 44], [44, 48], [68, 48], [82, 72], [108, 78]] },
];

const BRIDGES = [
  { x: -45, z: -13.2, len: 21, width: 4.6, angle: -0.22, style: 'concrete' },
  { x: 30, z: 10.4, len: 23, width: 4.8, angle: -0.29, style: 'truss' },
  { x: 78, z: 14.4, len: 19, width: 4.4, angle: 0.05, style: 'wood' },
];

const HILLS = [
  { x: 56, z: -76, r: 21, h: 4.8 },
  { x: 80, z: -64, r: 23, h: 5.8 },
  { x: 62, z: -50, r: 17, h: 3.8 },
  { x: 94, z: -84, r: 16, h: 4.2 },
  { x: 100, z: -52, r: 15, h: 3.4 },
];

const SEA = { x: 81, z: 110, w: 142, d: 55, top: 92 };
const SAND = { cx: 80, cz: 86, rx: 52, rz: 11 };

export const LANDMARKS = [
  { key: 'dhaka', x: -64, z: -54, label: 'DHAKA', sub: 'OLD TOWN', color: '#f0b35b' },
  { key: 'sylhet', x: 72, z: -64, label: 'SYLHET', sub: 'TEA COUNTRY', color: '#b9e36b' },
  { key: 'sundarbans', x: -78, z: 66, label: 'SUNDARBANS', sub: 'MANGROVE WILD', color: '#6ed0a0' },
  { key: 'coxs', x: 82, z: 82, label: "COX'S BAZAR", sub: 'SEA BEACH', color: '#ffd27d' },
  { key: 'padma', x: -2, z: 4, label: 'PADMA', sub: 'RIVER CROSSING', color: '#9edce3' },
];

export function heightAt(x, z) {
  let h = 0;
  for (const hill of HILLS) {
    const d = Math.hypot(x - hill.x, z - hill.z);
    if (d < hill.r) {
      const c = Math.cos((d / hill.r) * Math.PI * 0.5);
      h += hill.h * c * c;
    }
  }
  return h;
}

function pointDist(px, pz, x, z) { return Math.hypot(px - x, pz - z); }

function sampleCurve(pts, step = 1.2, closed = false) {
  // Catmull-Rom sampling that matches THREE.CatmullRomCurve3 centripetal-ish behavior closely
  const out = [];
  const n = pts.length;
  const get = (i) => pts[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(2, Math.ceil(segLen / step));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, z]);
    }
  }
  out.push(pts[n - 1]);
  return out;
}

export function inSea(x, z) { return z > SEA.top - 1.2 && x > SEA.x - SEA.w / 2 && x < SEA.x + SEA.w / 2; }
export function onSand(x, z) {
  const dx = (x - SAND.cx) / SAND.rx, dz = (z - SAND.cz) / SAND.rz;
  return dx * dx + dz * dz < 1.08;
}

export function generateWorld(seed = WORLD_SEED) {
  const rng = mulberry32(seed);
  const rr = (a, b) => a + (b - a) * rng();
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  const rivers = RIVERS.map((r) => ({ ...r, samples: sampleCurve(r.pts, 1.5) }));
  const roads = ROADS.map((r) => ({ ...r, samples: sampleCurve(r.pts, 1.3) }));

  function nearPath(samples, x, z, dist) {
    for (const [px, pz] of samples) if (pointDist(px, pz, x, z) < dist) return true;
    return false;
  }
  function waterDist(x, z) {
    let best = 999;
    for (const r of rivers) {
      for (const [px, pz] of r.samples) {
        const d = pointDist(px, pz, x, z) - r.width;
        if (d < best) best = d;
      }
    }
    return best;
  }
  function isWater(x, z, margin = 0) {
    for (const r of rivers) {
      const lim = r.width + margin;
      for (const [px, pz] of r.samples) if (pointDist(px, pz, x, z) < lim) return true;
    }
    return inSea(x, z);
  }
  function nearRoad(x, z, extra = 0) {
    for (const r of roads) if (nearPath(r.samples, x, z, r.w + 1.1 + extra)) return true;
    return false;
  }

  const buildings = [], colliders = [], trees = [], props = [], fields = [], bushes = [];
  const reserved = [
    { x: -64, z: -55, r: 13 },      // Dhaka palace
    { x: 76, z: -49, r: 8 },        // Tea estate bungalow
    { x: -70, z: 46, r: 5 },        // Watchtower
    { x: 106, z: 79, r: 5 },        // Lighthouse
    { x: 0, z: 0, r: 5 },
  ];
  const inReserved = (x, z, pad = 0) => reserved.some((q) => pointDist(q.x, q.z, x, z) < q.r + pad);

  const WALL = ['#d7a55f', '#c97f5c', '#d9c092', '#a8c2a2', '#c8877f', '#e1d2b0', '#b8a07a', '#d9b36c', '#8fb0ad', '#c98d57'];
  const ROOF = ['#9a4e38', '#8d533f', '#7d8989', '#b88a4a', '#6f8b84', '#b74e3f', '#586f6a'];
  const TRIM = ['#f0e4c6', '#e8dcc0', '#3e5c58', '#7f3f30', '#f4ead2'];

  function addBuilding(x, z, w, d, h, style = 'old', color = pick(WALL), roof = pick(ROOF), trim = pick(TRIM), rot = 0, collide = true) {
    const b = { x, z, w, d, h, rot, style, color, roof, trim };
    buildings.push(b);
    if (collide) colliders.push({ x, z, hw: Math.max(w, d) / 2 * 0.86 + 0.15, hd: Math.max(w, d) / 2 * 0.86 + 0.15 });
    return b;
  }

  // ---------- Dhaka Old Town ----------
  // Palace (Ahsan Manzil inspired original): main block + dome + corner pavilions
  addBuilding(-64, -55, 13, 9, 8.4, 'palace', '#d88f86', '#8e4a43', '#f6e6c9', 0);
  for (const [dx, dz] of [[-7.2, -5.1], [7.2, -5.1], [-7.2, 5.1], [7.2, 5.1]]) {
    addBuilding(-64 + dx, -55 + dz, 3.2, 3.2, 10.6, 'pavilion', '#e0a097', '#8e4a43', '#f6e6c9', 0);
  }
  colliders.push({ x: -64, z: -55, hw: 9.2, hd: 7.0 });

  // city blocks around the palace
  const dhakaSlots = [];
  for (let gx = -88; gx <= -36; gx += 7.4) for (let gz = -80; gz <= -32; gz += 6.8) dhakaSlots.push([gx + rr(-1.1, 1.1), gz + rr(-1.0, 1.0)]);
  for (const [x, z] of dhakaSlots) {
    if (pointDist(x, z, -64, -55) < 15 || nearRoad(x, z, 2.2) || isWater(x, z, 3) || inReserved(x, z, 1.5)) continue;
    if (Math.hypot(x + 22, z + 18) < 12) continue;
    const w = rr(4.0, 6.4), d = rr(4.0, 5.8), floors = Math.floor(rr(2, 5));
    addBuilding(x, z, w, d, floors * 2.65 + rr(0.2, 0.9), rng() < 0.16 ? 'modern' : 'old', pick(WALL), pick(ROOF), pick(TRIM), 0);
  }
  // a few landmark corner buildings just outside dense grid
  for (const [x, z, w, d, h, c] of [[-92, -72, 7, 6, 11, '#c8877f'], [-82, -86, 6, 5, 8, '#a8c2a2'], [-45, -78, 6, 5, 12, '#d7a55f'], [-95, -52, 5.5, 5, 9, '#e1d2b0']]) {
    if (!isWater(x, z, 2.5) && !nearRoad(x, z, 2.4)) addBuilding(x, z, w, d, h, 'old', c, pick(ROOF), pick(TRIM), 0);
  }

  // ---------- Villages: tin-roof homes around courtyards ----------
  function village(cx, cz, count, spread, reserve = 3.2) {
    let placed = 0, tries = 0;
    while (placed < count && tries++ < count * 30) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * spread;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (isWater(x, z, 2.4) || nearRoad(x, z, 2.2) || inReserved(x, z) || onSand(x, z) || heightAt(x, z) > 0.6) continue;
      const w = rr(3.2, 4.8), d = rr(2.8, 4.0);
      let ok = true;
      for (const b of buildings) if (Math.hypot(b.x - x, b.z - z) < reserve + Math.max(w, d) * 0.6) { ok = false; break; }
      if (!ok) continue;
      const roof = pick(['#a5523d', '#b26848', '#8b8680', '#7f9187', '#c08a4a', '#9b4d3e']);
      const wall = pick(['#c9a36f', '#b78c60', '#d7bd8e', '#9c7c56', '#cbb38a']);
      addBuilding(x, z, w, d, rr(2.5, 3.3), 'hut', wall, roof, '#6d5236', 0);
      placed++;
    }
  }
  village(20, 46, 8, 15);
  village(-32, 30, 5, 11);
  village(44, 34, 5, 10);
  village(-18, 72, 6, 12);
  village(10, -36, 5, 11);
  village(-24, -76, 5, 11);
  village(102, 24, 4, 10);
  village(-52, 100, 4, 10);

  // roadside tea stalls / tiny shops
  for (const [x, z, c] of [[-41, -33, '#d4a45c'], [15, -38, '#b9714e'], [32, 37, '#a8b88d'], [57, 49, '#d9b36c'], [-23, 39, '#c98a60'], [86, 62, '#e0c08a'], [-58, -42, '#cf9b6a']]) {
    if (!isWater(x, z, 1.8)) addBuilding(x, z, 2.7, 2.3, 2.6, 'hut', c, pick(['#a5523d', '#7f9187', '#b26848']), '#6d5236', 0);
  }

  // ---------- Sylhet Tea Estate ----------
  const estate = addBuilding(77, -48, 11, 4.6, 3.7, 'estate', '#efe4cd', '#a64c3e', '#f6ecd8', 0);
  // long veranda strip as visual only building block
  addBuilding(77, -45.3, 12.4, 1.5, 0.5, 'veranda', '#d9c6a2', '#7d8989', '#f6ecd8', 0, false);
  const teaRng = mulberry32(seed ^ 0x51f7);
  for (const hill of HILLS) {
    const rows = Math.ceil(hill.r / 1.85) * 2 + 2;
    for (let ix = -rows; ix <= rows; ix++) {
      for (let iz = -rows; iz <= rows; iz++) {
        const gx = hill.x + ix * 1.75 + (iz % 2) * 0.875;
        const gz = hill.z + iz * 1.58;
        const d = Math.hypot(gx - hill.x, gz - hill.z);
        if (d > hill.r * 0.9) continue;
        // contour rows: leave a curving path every fourth band
        const band = Math.floor((gz + 0.255 * (gx - hill.x) + 0.0007 * (gx - hill.x) ** 2) / 2.6);
        if (((band % 5) + 5) % 5 === 0) continue;
        if (Math.abs((gx - hill.x) * 0.35 + (gz - hill.z) * 0.7 - 5.5) < 1.6) continue; // footpath
        if (pointDist(gx, gz, 77, -48) < 8.5) continue;
        if (nearRoad(gx, gz, 1.6)) continue;
        if (gx > 100 && gz > -50) continue;
        const y = heightAt(gx, gz) + 0.34 + teaRng() * 0.1;
        bushes.push({ x: gx, y, z: gz, s: 0.82 + teaRng() * 0.28, c: Math.floor(teaRng() * 3) });
      }
    }
  }
  // Tea pickers' baskets / shade trees
  for (const [x, z] of [[64, -66], [74, -70], [86, -75], [70, -55], [92, -61], [54, -62]]) {
    if (!nearRoad(x, z, 0.8)) props.push({ type: 'shadeTree', x, z, s: rr(1.05, 1.45), rot: rng() * 6.28 });
  }
  props.push({ type: 'sign', x: 78, z: -43.5, rot: 0, text: 'SYLHET TEA ESTATE', color: '#e9dfbf' });

  // ---------- Cox's Bazar beach ----------
  for (let i = 0; i < 9; i++) {
    const x = 52 + i * 6.4 + rr(-1.2, 1.2), z = 74 + rr(-1.2, 2.2);
    if (isWater(x, z, 1) || nearRoad(x, z, 1.6)) { i--; continue; }
    const looks = ['#e9b36b', '#e07d6b', '#7fbfb1', '#f0d594', '#c8788d', '#7ea7c4'];
    addBuilding(x, z, rr(3.6, 4.8), rr(3.2, 4.0), rr(2.8, 3.7), i % 2 ? 'hut' : 'beach', pick(looks), pick(['#a5523d', '#b26848', '#8a7770', '#6f8b84']), '#f6ecd8', 0);
  }
  for (let i = 0; i < 34; i++) {
    const x = rr(42, 120), z = rr(79.5, 90.4);
    if (!onSand(x, z) || inSea(x, z) || nearRoad(x, z, 2.0) || pointDist(x, z, 106, 79) < 5) continue;
    if (rng() < 0.32) props.push({ type: 'umbrella', x, z, rot: rng() * 6.28, color: pick(['#ef7f63', '#f2c14e', '#49a8a0', '#e05f6f']) });
    else trees.push({ x, z, s: rr(0.95, 1.35), kind: 'palm', rot: rng() * 6.28, y: 0 });
  }
  // lighthouse
  props.push({ type: 'lighthouse', x: 106, z: 79, rot: 0 });
  colliders.push({ x: 106, z: 79, hw: 2.0, hd: 2.0 });
  props.push({ type: 'sign', x: 65, z: 80.5, rot: -0.1, text: "COX'S BAZAR BEACH", color: '#f1dfc0' });
  // fishing boats on shore & river
  for (const [x, z, rot, c] of [[58, 94.5, 0.4, '#b65b45'], [92, 98, -0.3, '#3f7e84'], [112, 95.5, 0.9, '#d19a4e'], [-22, -1, 0.4, '#9c5c40'], [40, 17, -0.2, '#3f7e84'], [-62, -13, 0.1, '#c08545'], [60, '18', -0.25, '#a65a44'], [-13, 74, 1.1, '#3f7e84']]) {
    props.push({ type: 'boat', x, z: Number(z), rot, color: c });
  }

  // ---------- Sundarbans mangroves ----------
  const suRng = mulberry32(seed ^ 0x5a17);
  let mangroves = 0;
  for (let tries = 0; tries < 1500 && mangroves < 138; tries++) {
    const x = rr(-112, -36), z = rr(34, 112);
    if (waterDist(x, z) < 2.2) continue;
    if (nearRoad(x, z, 2.0) || onSand(x, z) || Math.hypot(x, z) > 113) continue;
    if (inReserved(x, z) || pointDist(x, z, -70, 46) < 3) continue;
    let ok = true;
    for (const b of buildings) if (pointDist(b.x, b.z, x, z) < 4.5) { ok = false; break; }
    if (!ok) continue;
    trees.push({ x, z, s: 0.85 + suRng() * 0.85, kind: 'mangrove', rot: suRng() * 6.28, y: 0 });
    mangroves++;
  }
  props.push({ type: 'watchtower', x: -70, z: 46, rot: 0.2 });
  colliders.push({ x: -70, z: 46, hw: 2.2, hd: 2.2 });
  props.push({ type: 'sign', x: -61, z: 52, rot: 0.5, text: 'SUNDARBANS RESERVE', color: '#dce3b8' });

  // ---------- General trees ----------
  let placedTrees = 0;
  for (let tries = 0; tries < 2400 && placedTrees < 210; tries++) {
    const x = rr(-114, 114), z = rr(-114, 114);
    if (Math.hypot(x, z) > 114) continue;
    if (isWater(x, z, 2.0) || nearRoad(x, z, 2.2) || onSand(x, z) || heightAt(x, z) > 0.8 || inReserved(x, z, 1)) continue;
    if (x > 38 && z > 68) continue; // beach & sea zone managed separately
    if (x > 36 && x < 100 && z < -34) continue; // tea hills keep their own planting
    if (x < -36 && z > 34) continue; // Sundarbans managed
    // Dhaka city core: only sparse trees
    const inDhaka = x < -32 && z < -28;
    if (inDhaka && rng() > 0.08) continue;
    let ok = true;
    for (const b of buildings) if (pointDist(b.x, b.z, x, z) < Math.max(b.w, b.d) * 0.6 + 2.2) { ok = false; break; }
    if (!ok) continue;
    let crowd = false;
    for (const t of trees) if (pointDist(t.x, t.z, x, z) < 3.0) { crowd = true; break; }
    if (crowd) continue;
    const kind = (x > 20 && z > 35 && rng() < 0.38) ? 'palm' : (rng() < 0.34 ? 'banyan' : 'leafy');
    trees.push({ x, z, s: kind === 'palm' ? rr(0.85, 1.2) : rr(0.7, 1.45), kind, rot: rng() * 6.28, y: heightAt(x, z) });
    placedTrees++;
  }
  // avenue trees along main roads
  for (const r of roads.slice(0, 5)) {
    for (let i = 6; i < r.samples.length - 6; i += 9) {
      const [px, pz] = r.samples[i]; const [qx, qz] = r.samples[i + 1] || r.samples[i - 1];
      const dx = qx - px, dz = qz - pz, l = Math.hypot(dx, dz) || 1;
      for (const side of [-1, 1]) {
        if (rng() < 0.28) continue;
        const x = px + (-dz / l) * (r.w + 1.7) * side, z = pz + (dx / l) * (r.w + 1.7) * side;
        if (isWater(x, z, 1.8) || onSand(x, z) || heightAt(x, z) > 1.2 || inReserved(x, z, 1)) continue;
        let ok = true;
        for (const b of buildings) if (pointDist(b.x, b.z, x, z) < Math.max(b.w, b.d) * 0.55 + 1.4) { ok = false; break; }
        for (const t of trees) if (pointDist(t.x, t.z, x, z) < 2.6) { ok = false; break; }
        if (!ok) continue;
        trees.push({ x, z, s: rr(0.72, 1.02), kind: 'leafy', rot: rng() * 6.28, y: heightAt(x, z) });
      }
    }
  }

  // ---------- Paddy fields ----------
  const fieldDefs = [
    [-18, 58, 13, 9, 0.12, 0], [4, 68, 14, 10, -0.08, 1], [42, 26, 14, 10, 0.18, 0], [-34, 14, 13, 9, -0.2, 2],
    [-2, -76, 15, 10, 0.05, 1], [32, -78, 13, 9, 0.14, 0], [106, 36, 12, 11, 0.2, 2], [-76, 98, 13, 9, -0.1, 1],
    [6, -58, 11, 7, 0.02, 2], [104, -26, 10, 8, -0.1, 0], [58, 96, 16, 7, 0.03, 1], [-16, 96, 12, 8, -0.12, 0],
  ];
  for (const [x, z, w, d, rot, c] of fieldDefs) {
    if (isWater(x, z, 2)) continue;
    let clash = false;
    for (const b of buildings) if (pointDist(b.x, b.z, x, z) < Math.max(w, d) * 0.55 + 2) { clash = true; break; }
    if (clash || heightAt(x, z) > 0.4) continue;
    fields.push({ x, z, w, d, rot, c, y: 0.07 });
  }

  // ---------- Vehicles ----------
  const vehicles = [
    { id: 'v1', x: -39, z: 6, yaw: 0.2, color: '#c9a24b', name: 'Delta Jeep' },
    { id: 'v2', x: 25, z: 30, yaw: -0.2, color: '#3f7b70', name: 'Tea Runner' },
    { id: 'v3', x: 72, z: 36, yaw: 0.1, color: '#b65a43', name: 'Beach Rover' },
    { id: 'v4', x: -10, z: -57, yaw: 1.2, color: '#d0b060', name: 'City Hauler' },
  ].map((v) => {
    // nudge off colliders if needed
    let best = { x: v.x, z: v.z };
    for (let k = 0; k < 16; k++) {
      let hit = false;
      for (const c of colliders) if (Math.abs(best.x - c.x) < c.hw + 2.4 && Math.abs(best.z - c.z) < c.hd + 2.4) { hit = true; break; }
      if (!hit && !isWater(best.x, best.z, 1.0)) break;
      const a = k * 1.7 + 0.6; best = { x: v.x + Math.cos(a) * (1.5 + k * 0.7), z: v.z + Math.sin(a) * (1.5 + k * 0.7) };
    }
    return { ...v, x: +best.x.toFixed(2), z: +best.z.toFixed(2) };
  });

  // ---------- Spawn points: 50 safe drop spots in an inner ring ----------
  const spawnRng = mulberry32(seed ^ 0x9e3779b9);
  const spawns = [];
  for (let tries = 0; tries < 8000 && spawns.length < 50; tries++) {
    const a = spawnRng() * Math.PI * 2, rad = 32 + spawnRng() * 40;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (isWater(x, z, 1.5) || inSea(x, z) || heightAt(x, z) > 1.6) continue;
    let ok = true;
    for (const c of colliders) if (Math.abs(x - c.x) < c.hw + 1.8 && Math.abs(z - c.z) < c.hd + 1.8) { ok = false; break; }
    if (!ok) continue;
    for (const s of spawns) if (Math.hypot(s.x - x, s.z - z) < 4.4) { ok = false; break; }
    if (!ok) continue;
    spawns.push({ x: +x.toFixed(2), z: +z.toFixed(2), yaw: Math.atan2(x, z) });
  }
  while (spawns.length < 50) { const a = spawns.length * 0.1257 + 0.3; spawns.push({ x: +(Math.cos(a) * 46).toFixed(2), z: +(Math.sin(a) * 46).toFixed(2), yaw: Math.atan2(Math.cos(a), Math.sin(a)) }); }

  // sandbank edges and misc props
  for (const [x, z, rot] of [[50, 84, 0.4], [68, 87, -0.2], [90, 86.5, 0.1], [112, 86, -0.5]]) props.push({ type: 'lifeguard', x, z, rot });
  for (const [x, z, rot] of [[-70, -26, 0.3], [-28, -14, -0.2], [0, -1, 0.4], [48, 22, -0.3], [92, 23, 0.1], [82, 11, -0.5]]) {
    if (!nearRoad(x, z, 0.5)) props.push({ type: 'ghat', x, z, rot });
  }
  for (let i = 0; i < 10; i++) {
    const x = rr(-50, 50), z = rr(30, 60);
    if (!isWater(x, z, 2) && !nearRoad(x, z, 2.5)) props.push({ type: 'haystack', x, z, rot: rng() * 6.28, s: rr(0.7, 1.05) });
  }
  for (const [x, z] of [[-56, -44], [-70, -42], [-52, -66], [-78, -66], [-60, -72], [-41, -50]]) {
    props.push({ type: 'rickshaw', x, z, rot: rng() * 6.28, color: pick(['#d23c3c', '#e6a435', '#2e8f8a', '#b34a8c']) });
  }

  props.push({ type: 'sign', x: -55, z: -38.5, rot: 0.2, text: 'DHAKA OLD TOWN', color: '#f3d9a9' });
  props.push({ type: 'sign', x: 0, z: 52, rot: 0.3, text: 'DELTA CROSSING', color: '#e9e2c8' });

  return {
    seed, rivers, roads, bridges: BRIDGES, hills: HILLS, sea: SEA, sand: SAND,
    buildings, colliders, trees, props, fields, bushes, vehicles, spawns, landmarks: LANDMARKS,
    waterDist,
  };
}

export const SKINS = [
  { id: 0, name: 'Delta Ranger', shirt: '#3a6a52', pants: '#3c3c32', accent: '#e4c45c', helmet: '#c99a4a', style: 'helmet' },
  { id: 1, name: 'Tea Garden Scout', shirt: '#88a646', pants: '#46523a', accent: '#f2e3b3', helmet: '#d8cf9d', style: 'cap' },
  { id: 2, name: 'Sundarban Tiger', shirt: '#c9853f', pants: '#333a2f', accent: '#2b2b24', helmet: '#3a3f33', style: 'bandana' },
  { id: 3, name: 'Cox’s Wave Rider', shirt: '#2e93a0', pants: '#e9dfc4', accent: '#ffd066', helmet: '#e9dfc4', style: 'cap' },
  { id: 4, name: 'Dhaka Night Rider', shirt: '#3b3f56', pants: '#23252c', accent: '#d9544a', helmet: '#d9544a', style: 'helmet' },
  { id: 5, name: 'Padma Ferryman', shirt: '#d7c7a1', pants: '#4a5a5b', accent: '#b8473d', helmet: '#b8473d', style: 'bandana' },
];

export const BOT_NAMES = [
  'Tisha_Rajshahi', 'Arif_Sylhet', 'Mehedi_Dhaka', 'Nusrat_Ctg', 'Rakib_Khulna', 'Sadia_Bogra', 'Imran_Comilla', 'Mim_Jessore',
  'Farhan_Narayanganj', 'Priya_Mymensingh', 'Sabbir_Rangpur', 'Anika_Barishal', 'Tanvir_Gazipur', 'Jannat_Coxs', 'Rifat_Pabna', 'Lamia_Noakhali',
  'Shakib_Dinajpur', 'Tania_Tangail', 'Nafis_Kustia', 'Rupa_Sundarban', 'Zayan_Sylhet', 'Maya_Dhaka', 'Rohan_Chittagong', 'Ishita_Kuakata',
  'Ayaan_Padma', 'Riya_Sylhet', 'Sajid_Mirpur', 'Tasmia_Uttara', 'Nayeem_Dhanmondi', 'Bushra_Mohakhali', 'Fahim_Banani', 'Afsana_Gulshan',
  'Rashed_Savar', 'Mahi_Keraniganj', 'Sohel_Narail', 'Payel_Jashore', 'Rasel_Satkhira', 'Mitu_Bagerhat', 'Hasan_Patuakhali', 'Samira_Bhola',
  'Jubayer_Kishoreganj', 'Ayesha_Munshiganj', 'Riyad_Faridpur', 'Munia_Gopalganj', 'Shanto_Madpur', 'Lubna_Shariatpur', 'Rana_Netrokona', 'Tuli_Sunamganj',
  'Sohag_Habiganj', 'Ananna_Moulvibazar',
];

export const MODES = {
  classic: { name: 'CLASSIC DELTA', scale: 1, desc: 'Full map · 50 fighters · balanced zone' },
  blitz: { name: 'BLITZ DELTA', scale: 0.68, desc: 'Faster zone · 50 fighters · non-stop action' },
};
