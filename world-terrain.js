// Terrain, rivers, sea, roads, bridges and crop fields.
import * as THREE from './vendor/three.module.js';
import { heightAt, BOUNDARY } from './map.js';
import { ribbonGeometry, grassTexture, waterTexture, stripeTexture } from './gfx-utils.js';

function shadow(mesh, cast = false, receive = true) { mesh.castShadow = cast; mesh.receiveShadow = receive; return mesh; }

export function buildTerrain(group, world) {
  // One height-field mesh (0..6 m tea hills) using the shared height function.
  const geo = new THREE.PlaneGeometry(276, 276, 138, 138);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = -pos.getY(i);
    pos.setZ(i, heightAt(x, z));
  }
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.98, metalness: 0 });
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
  group.add(ground);

  // Region ground washes
  const patch = (x, z, rx, rz, color, y = 0.018) => {
    const g = new THREE.CircleGeometry(1, 56); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.position.set(x, y, z); m.scale.set(rx, 1, rz); m.receiveShadow = true; group.add(m);
  };
  patch(-67, -55, 37, 30, '#b09a73', 0.035);          // Dhaka old town earth
  patch(-76, 69, 43, 43, '#57744f', 0.022);            // Sundarbans shade
  patch(80, 86, 54, 13.5, '#e8d09d', 0.04);            // Cox's Bazar sand
  patch(80, 86, 38, 8.5, '#efd9aa', 0.045);
  patch(67, -65, 43, 34, '#6f9153', 0.016);            // Sylhet estate lushness

  // Circular delta boundary marker (subtle posts of light on the storm line)
  const ringMat = new THREE.MeshBasicMaterial({ color: '#d8ff3e', transparent: true, opacity: 0.32, depthWrite: false });
  const ringGeo = new THREE.RingGeometry(BOUNDARY - 0.35, BOUNDARY, 128);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, ringMat); ring.position.y = 0.14; group.add(ring);

  // Tiny wildflower specks / bushes across open fields for texture (instanced)
  // (main tea bushes are added by nature builder)
}

export function buildWater(group, world, track) {
  const tex = waterTexture();
  const bankMat = new THREE.MeshStandardMaterial({ color: '#d6c28e', roughness: 1 });
  const waterMat = new THREE.MeshStandardMaterial({
    map: tex, vertexColors: true, roughness: 0.22, metalness: 0.12,
    color: '#ffffff', emissive: '#0c2b31', emissiveIntensity: 0.35,
  });
  const seaMat = new THREE.MeshStandardMaterial({
    map: tex, color: '#3a96a3', roughness: 0.2, metalness: 0.15, emissive: '#0c2b31', emissiveIntensity: 0.35,
  });
  track.waterMats.push(waterMat, seaMat);

  for (const r of world.rivers) {
    const bank = shadow(new THREE.Mesh(ribbonGeometry(r.samples, r.width + 2.1, 0.03, 1), bankMat), false, true);
    group.add(bank);
    const mid = new THREE.Color('#3d93a3'), edge = new THREE.Color('#8fd3cf');
    const geo = ribbonGeometry(r.samples, r.width, 0.065, 5, (t, c) => { c.copy(mid).lerp(edge, Math.pow(Math.abs(t - 0.5) * 2, 2.2)); });
    const water = shadow(new THREE.Mesh(geo, waterMat), false, false);
    group.add(water);
    // bright centre glint
    const glintMat = new THREE.MeshBasicMaterial({ color: '#a6e2dc', transparent: true, opacity: 0.22, depthWrite: false });
    const glint = new THREE.Mesh(ribbonGeometry(r.samples, Math.max(0.25, r.width * 0.08), 0.08, 1), glintMat);
    group.add(glint);
  }

  // Sea (south-east)
  const sea = world.sea;
  const seaGeo = new THREE.PlaneGeometry(sea.w, sea.d);
  seaGeo.rotateX(-Math.PI / 2);
  const uv = seaGeo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 16, uv.getY(i) * 6);
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.position.set(sea.x, 0.075, sea.top + sea.d / 2);
  group.add(seaMesh);

  // Foam along the shoreline
  const foamSamples = [[30, 93.4], [48, 92.7], [66, 92.1], [84, 92.0], [102, 92.5], [118, 93.6], [134, 95.4]];
  const foam = new THREE.Mesh(ribbonGeometry(foamSamples, 0.42, 0.09, 1), new THREE.MeshBasicMaterial({ color: '#e7f7f0', transparent: true, opacity: 0.72, depthWrite: false }));
  group.add(foam);
  const foam2 = new THREE.Mesh(ribbonGeometry(foamSamples.map(([x, z]) => [x, z + 1.7]), 0.16, 0.088, 1), new THREE.MeshBasicMaterial({ color: '#d4f1ea', transparent: true, opacity: 0.45, depthWrite: false }));
  group.add(foam2);

  // Ponds in villages (small reflective teal discs)
  const pondMat = new THREE.MeshStandardMaterial({ color: '#4b9aa0', roughness: 0.25, metalness: 0.1 });
  for (const [x, z, rx, rz] of [[27, 55, 3.4, 2.2], [-38, 22, 3.0, 2.0], [112, 29, 3.2, 2.4], [-8, -52, 2.8, 1.9], [48, 60, 3.0, 2.2], [-40, 92, 3.3, 2.4]]) {
    if (world.waterDist(x, z) < 1.5) continue;
    const g = new THREE.CircleGeometry(1, 28); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, pondMat); m.position.set(x, 0.06, z); m.scale.set(rx, 1, rz); group.add(m);
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.07, 28), bankMat); rim.rotation.x = -Math.PI / 2; rim.position.set(x, 0.055, z); rim.scale.set(rx, rz, 1); group.add(rim);
  }
}

export function buildRoads(group, world) {
  const shoulderMat = new THREE.MeshStandardMaterial({ color: '#ad9b79', roughness: 1 });
  const roadMat = new THREE.MeshStandardMaterial({ color: '#85765c', roughness: 0.95 });
  const lineMat = new THREE.MeshStandardMaterial({ color: '#d6c18d', roughness: 0.9 });
  for (const r of world.roads) {
    group.add(shadow(new THREE.Mesh(ribbonGeometry(r.samples, r.w + 0.6, 0.085, 1), shoulderMat), false, true));
    group.add(shadow(new THREE.Mesh(ribbonGeometry(r.samples, r.w, 0.1, 1), roadMat), false, true));
    if (r.w > 1.7) group.add(new THREE.Mesh(ribbonGeometry(r.samples, 0.075, 0.112, 1), lineMat));
  }
}

function addBeam(group, a, b, thick, mat) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const m = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, len), mat);
  m.position.copy(A).lerp(B, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), B.clone().sub(A).normalize());
  m.castShadow = true; group.add(m);
}
function addBox(group, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m;
}

export function buildBridges(group, world) {
  const concrete = new THREE.MeshStandardMaterial({ color: '#cfc4aa', roughness: 0.9 });
  const concreteDark = new THREE.MeshStandardMaterial({ color: '#a99e86', roughness: 0.95 });
  const road = new THREE.MeshStandardMaterial({ color: '#83745b', roughness: 0.93 });
  const line = new THREE.MeshStandardMaterial({ color: '#e0cc98', roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: '#b44b3c', roughness: 0.55, metalness: 0.35 });
  const steelCream = new THREE.MeshStandardMaterial({ color: '#e5d9b8', roughness: 0.6, metalness: 0.2 });
  const plankA = new THREE.MeshStandardMaterial({ color: '#a9845b', roughness: 0.95 });
  const plankB = new THREE.MeshStandardMaterial({ color: '#92704b', roughness: 0.95 });
  const postMat = new THREE.MeshStandardMaterial({ color: '#6d5137', roughness: 0.95 });
  const lampMat = new THREE.MeshStandardMaterial({ color: '#f6e9b0', emissive: '#ffdf8a', emissiveIntensity: 0.9 });

  for (const b of world.bridges) {
    const g = new THREE.Group(); g.position.set(b.x, 0, b.z); g.rotation.y = b.angle; group.add(g);
    const { len, width } = b;
    // piers
    for (const z of [-len * 0.3, 0, len * 0.3]) for (const x of [-width * 0.34, width * 0.34]) {
      addBox(g, 0.72, 3.2, 0.95, concreteDark, x, -1.05, z);
    }
    if (b.style === 'concrete') {
      addBox(g, width, 0.46, len, concrete, 0, 0.38, 0);
      addBox(g, width - 0.9, 0.06, len, road, 0, 0.64, 0, 0, 0, 0, false);
      for (let i = -len / 2 + 1; i < len / 2; i += 2.2) addBox(g, 0.16, 0.035, 1.1, line, 0, 0.68, i, 0, 0, 0, false);
      for (const x of [-(width / 2 - 0.12), width / 2 - 0.12]) {
        addBox(g, 0.26, 0.95, len, concrete, x, 1.02, 0);
        addBox(g, 0.34, 0.12, len, concreteDark, x, 1.55, 0);
        for (let z = -len / 2 + 1; z <= len / 2 - 1; z += 3.8) {
          addBox(g, 0.34, 1.75, 0.34, concrete, x, 1.42, z);
          const lamp = addBox(g, 0.26, 0.26, 0.26, lampMat, x, 2.42, z, 0, 0, 0, false);
          lamp.userData.lamp = true;
        }
      }
    } else if (b.style === 'truss') {
      addBox(g, width, 0.3, len, steelCream, 0, 0.46, 0);
      addBox(g, width - 0.8, 0.07, len, road, 0, 0.65, 0, 0, 0, 0, false);
      for (let i = -len / 2 + 1.2; i < len / 2; i += 2.8) addBox(g, 0.16, 0.035, 1.2, line, 0, 0.69, i, 0, 0, 0, false);
      const top = 3.55, half = len / 2 - 0.35, bays = 5, step = (len - 0.7) / bays;
      for (const x of [-(width / 2 - 0.14), width / 2 - 0.14]) {
        addBeam(g, [x, top, -half], [x, top, half], 0.28, steel);                 // top chord
        addBeam(g, [x, 0.68, -half], [x, 0.68, half], 0.3, steelCream);          // bottom chord
        for (let i = 0; i <= bays; i++) {
          const z = -half + i * step;
          addBeam(g, [x, 0.68, z], [x, top, z], 0.2, steel);
          if (i < bays) {
            const z2 = z + step;
            addBeam(g, [x, 0.68, z], [x, top, z2], 0.17, i % 2 ? steel : steelCream);
            addBeam(g, [x, top, z], [x, 0.68, z2], 0.17, i % 2 ? steelCream : steel);
            addBeam(g, [x, top, z], [x, top, z2], 0.28, steel);
          }
        }
      }
      // overhead cross braces
      for (let i = 0; i <= bays; i++) {
        const z = -half + i * step; const x = width / 2 - 0.14;
        addBeam(g, [-x, top, z], [x, top, z], 0.2, steel);
        if (i < bays) { const z2 = z + step; addBeam(g, [-x, top, z], [x, top, z2], 0.11, steelCream); addBeam(g, [x, top, z], [-x, top, z2], 0.11, steelCream); }
      }
      // name board on the truss
      addBox(g, width * 0.7, 0.9, 0.12, new THREE.MeshStandardMaterial({ color: '#1e3a34', roughness: 0.8 }), 0, 4.45, -half + 0.1);
    } else {
      // wooden ferry bridge
      addBox(g, width, 0.22, len, plankB, 0, 0.4, 0);
      const n = Math.floor(len / 0.74);
      for (let i = 0; i < n; i++) {
        const z = -len / 2 + 0.4 + i * 0.74;
        addBox(g, width + 0.3, 0.08, 0.62, i % 2 ? plankA : plankB, 0, 0.56, z, 0, (i % 3 - 1) * 0.012, 0);
      }
      for (let z = -len / 2 + 0.6; z <= len / 2 - 0.5; z += 2.35) for (const x of [-(width / 2 - 0.14), width / 2 - 0.14]) {
        addBox(g, 0.2, 1.5, 0.2, postMat, x, 1.2, z);
      }
      for (const x of [-(width / 2 - 0.14), width / 2 - 0.14]) {
        addBeam(g, [x, 1.85, -len / 2 + 0.5], [x, 1.85, len / 2 - 0.5], 0.09, postMat);
        addBeam(g, [x, 1.35, -len / 2 + 0.5], [x, 1.35, len / 2 - 0.5], 0.06, postMat);
      }
    }
  }
}

const FIELD_PALETTES = [
  ['#6f9c3f', '#8db64e', '#5e8938', '#abc969'],
  ['#b9a53d', '#d6c25a', '#9f8b31', '#e0cd72'],
  ['#4f8f5e', '#6aa774', '#42804f', '#8bc194'],
  ['#8ca449', '#a9bf62', '#758d3b', '#c7d485'],
];
let fieldMats = null;
export function buildFields(group, world) {
  if (!fieldMats) fieldMats = FIELD_PALETTES.map((p) => new THREE.MeshStandardMaterial({ map: stripeTexture(p, 9), roughness: 1 }));
  for (const f of world.fields) {
    const geo = new THREE.PlaneGeometry(f.w, f.d); geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, fieldMats[f.c % fieldMats.length]);
    m.position.set(f.x, f.y, f.z); m.rotation.y = f.rot; m.receiveShadow = true; group.add(m);
    // raised earth bunds around the plot
    const bundMat = new THREE.MeshStandardMaterial({ color: '#8a805c', roughness: 1 });
    const frame = new THREE.Group(); frame.position.set(f.x, f.y + 0.02, f.z); frame.rotation.y = f.rot;
    for (const [w, d, x, z] of [[f.w + 0.5, 0.32, 0, -f.d / 2], [f.w + 0.5, 0.32, 0, f.d / 2], [0.32, f.d, -f.w / 2, 0], [0.32, f.d, f.w / 2, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), bundMat); b.position.set(x, 0, z); b.receiveShadow = true; frame.add(b);
    }
    group.add(frame);
  }
}
