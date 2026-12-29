// Instanced town architecture + hand-built Dhaka palace landmark.
import * as THREE from './vendor/three.module.js';
import { heightAt, mulberry32 } from './map.js';
import { makeInstanced, item, gableGeometry, makeCanvasTexture } from './gfx-utils.js';

export function buildBuildings(group, world) {
  const rng = mulberry32((world.seed ^ 0x0b01d1) >>> 0);
  const wallItems = [], roofItems = [], gableItems = [], windowItems = [], doorItems = [], extraItems = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1); unitBox.translate(0, 0.5, 0);
  const unitRoof = new THREE.BoxGeometry(1, 1, 1);
  const unitGable = gableGeometry();
  const unitWin = new THREE.BoxGeometry(1, 1, 1);
  const unitExtra = new THREE.BoxGeometry(1, 1, 1);

  for (const b of world.buildings) {
    const base = heightAt(b.x, b.z);
    const { x, z, w, d, h, color, roof, trim, style } = b;
    wallItems.push(item(x, base, z, w, h, d, 0, color));

    if (style === 'hut' || style === 'beach' || style === 'estate') {
      const rh = style === 'estate' ? 1.7 : 1.05 + Math.min(1.2, h * 0.28);
      gableItems.push(item(x, base + h, z, w + (style === 'hut' ? 1.0 : 0.8), rh, d + 0.9, 0, roof));
      // ridge beam
      roofItems.push(item(x, base + h + rh - 0.02, z, w + (style === 'hut' ? 1.05 : 0.85), 0.12, 0.22, 0, trim));
      // door on south face
      doorItems.push(item(x + (style === 'estate' ? -3 : 0), base + 0.95, z + d / 2 + 0.055, 0.88, 1.82, 0.1, 0, '#3c2b20'));
      if (style === 'hut') {
        // little porch posts + veranda slab
        roofItems.push(item(x, base + 2.25, z + d / 2 + 0.55, w + 0.6, 0.1, 1.15, 0, roof));
        for (const px of [-w / 2 + 0.25, w / 2 - 0.25]) extraItems.push(item(x + px, base, z + d / 2 + 0.95, 0.16, 2.25, 0.16, 0, '#6a5038'));
        // window
        windowItems.push(item(x + w / 2 - 0.85, base + 1.55, z + d / 2 + 0.055, 0.55, 0.62, 0.09, 0, '#314b4b'));
      } else if (style === 'beach') {
        windowItems.push(item(x - w / 2 + 0.9, base + 1.55, z + d / 2 + 0.055, 0.62, 0.62, 0.09, 0, '#2f5558'));
        extraItems.push(item(x + w / 2 - 0.9, base + 1.55, z + d / 2 + 0.055, 0.62, 0.62, 0.09, 0, '#2f5558'));
      } else {
        // estate veranda columns
        for (let i = 0; i < 7; i++) {
          const px = x - w / 2 + 0.3 + i * ((w - 0.6) / 6);
          extraItems.push(item(px, base, z + d / 2 + 2.35, 0.24, 3.0, 0.24, 0, '#f6ecd8'));
        }
        for (let i = 0; i < 4; i++) windowItems.push(item(x - w / 2 + 1.7 + i * 2.5, base + 1.8, z + d / 2 + 0.055, 0.7, 1.25, 0.1, 0, '#33565a'));
      }
      continue;
    }

    // flat roofs & parapets
    const over = style === 'pavilion' || style === 'veranda' ? 0.35 : 0.5;
    roofItems.push(item(x, base + h, z, w + over, 0.28, d + over, 0, roof));
    roofItems.push(item(x, base + h - 0.08, z, w + over + 0.22, 0.12, d + over + 0.22, 0, trim));
    if (style === 'modern') {
      extraItems.push(item(x + w * 0.18, base + h + 0.28, z - d * 0.14, 1.5, 1.25, 1.4, 0, '#d9d3c2'));
      extraItems.push(item(x - w * 0.22, base + h + 0.28, z + d * 0.12, 1.15, 1.0, 1.15, 0, '#8d9e93'));
    } else if (style === 'old' || style === 'palace') {
      // rooftop parapet corner posts
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        extraItems.push(item(x + sx * (w / 2 + over / 2 - 0.18), base + h + 0.28, z + sz * (d / 2 + over / 2 - 0.18), 0.38, 0.72, 0.38, 0, trim));
      }
    }
    if (style === 'pavilion') {
      // slim arched openings on all 4 sides
      windowItems.push(item(x, base + 4.6, z + d / 2 + 0.05, 0.85, 2.5, 0.1, 0, '#2d4848'));
      windowItems.push(item(x, base + 4.6, z - d / 2 - 0.05, 0.85, 2.5, 0.1, 0, '#2d4848'));
      windowItems.push(item(x + w / 2 + 0.05, base + 4.6, z, 0.1, 2.5, 0.85, 0, '#2d4848'));
      windowItems.push(item(x - w / 2 - 0.05, base + 4.6, z, 0.1, 2.5, 0.85, 0, '#2d4848'));
      continue;
    }
    // window grids
    const floors = Math.max(1, Math.floor((h - 1.0) / 2.55));
    const wide = style === 'modern';
    const colsX = Math.max(1, Math.floor((w - 1.0) / (wide ? 2.1 : 1.65)));
    const colsZ = Math.max(1, Math.floor((d - 1.0) / (wide ? 2.1 : 1.65)));
    for (let f = 0; f < floors; f++) {
      const wy = base + 1.9 + f * 2.55;
      if (wy + 0.55 > base + h - 0.05) break;
      for (let c = 0; c < colsX; c++) {
        const wx = x - w / 2 + (c + 0.5) * (w / colsX);
        for (const sz of [-1, 1]) {
          // leave space for the door on the ground floor, south side
          if (f === 0 && sz === 1 && Math.abs(wx - x) < 0.75) continue;
          windowItems.push(item(wx, wy, z + sz * (d / 2 + 0.052), wide ? 0.95 : 0.6, wide ? 1.15 : 0.92, 0.1, 0, sz > 0 ? '#2c494a' : '#335355'));
        }
      }
      for (let c = 0; c < colsZ; c++) {
        const wz = z - d / 2 + (c + 0.5) * (d / colsZ);
        for (const sx of [-1, 1]) windowItems.push(item(x + sx * (w / 2 + 0.052), wy, wz, 0.1, wide ? 1.15 : 0.92, wide ? 0.95 : 0.6, 0, '#2c494a'));
      }
    }
    // ground-floor door & awning on south side
    doorItems.push(item(x, base + 1.08, z + d / 2 + 0.06, 1.0, 2.05, 0.11, 0, style === 'veranda' ? '#4a5f5c' : '#3e2c21'));
    if (style === 'old' || style === 'veranda') {
      roofItems.push(item(x, base + 2.38, z + d / 2 + 0.45, Math.min(w - 0.6, 2.6), 0.09, 0.95, 0, roof));
    }
  }

  const wallMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
  const winMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.32, metalness: 0.25 });
  const doorMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 });

  group.add(makeInstanced(unitBox, wallMat, wallItems, { castShadow: true, receiveShadow: true }));
  group.add(makeInstanced(unitRoof, roofMat, roofItems, { castShadow: true, receiveShadow: true }));
  group.add(makeInstanced(unitGable, roofMat, gableItems, { castShadow: true, receiveShadow: true }));
  group.add(makeInstanced(unitWin, winMat, windowItems, { castShadow: false, receiveShadow: false }));
  group.add(makeInstanced(unitWin, doorMat, doorItems, { castShadow: false, receiveShadow: false }));
  if (extraItems.length) group.add(makeInstanced(unitExtra, wallMat, extraItems, { castShadow: true, receiveShadow: true }));
}

function flagTexture() {
  return makeCanvasTexture(128, 80, (ctx, w, h) => {
    ctx.fillStyle = '#0d7a45'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e33a3a'; ctx.beginPath(); ctx.arc(w * 0.43, h * 0.5, h * 0.28, 0, Math.PI * 2); ctx.fill();
  });
}

export function buildLandmarks(group, world) {
  const cream = new THREE.MeshStandardMaterial({ color: '#f3e2c2', roughness: 0.8 });
  const pink = new THREE.MeshStandardMaterial({ color: '#d5847d', roughness: 0.72 });
  const rose = new THREE.MeshStandardMaterial({ color: '#c4625d', roughness: 0.62, metalness: 0.05 });
  const teal = new THREE.MeshStandardMaterial({ color: '#27494b', roughness: 0.4, metalness: 0.2 });
  const gold = new THREE.MeshStandardMaterial({ color: '#e9bd5a', roughness: 0.35, metalness: 0.65 });
  const brick = new THREE.MeshStandardMaterial({ color: '#b76458', roughness: 0.9 });
  const box = (w, h, d, mat, x, y, z, cast = true) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; };
  const cyl = (rt, rb, h, seg, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); m.castShadow = true; group.add(m); return m; };
  const dome = (r, mat, x, y, z, sy = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), mat); m.position.set(x, y, z); m.scale.y = sy; m.castShadow = true; group.add(m); return m; };

  // ----- Dhaka palace (Ahsan Manzil inspired original) -----
  const px = -64, pz = -55, base = heightAt(px, pz);
  // plinth and grand stairs (south side)
  box(14.8, 0.75, 10.6, cream, px, base + 0.375, pz, false);
  for (let i = 0; i < 5; i++) box(5.4, 0.2, 0.62, brick, px, base + 0.62 - i * 0.15, pz + 5.25 + i * 0.55, false);
  // facade columns
  for (let i = 0; i < 6; i++) {
    const cx = px - 5.5 + i * 2.2;
    cyl(0.24, 0.28, 3.2, 10, cream, cx, base + 3.2, pz + 4.62);
    box(0.72, 0.24, 0.72, cream, cx, base + 4.9, pz + 4.62);
    box(0.72, 0.24, 0.72, cream, cx, base + 1.45, pz + 4.62);
  }
  box(13.4, 0.42, 1.1, cream, px, base + 5.15, pz + 4.55);
  // arched central doorway + flanking doorways
  box(2.6, 3.6, 0.3, teal, px, base + 2.1, pz + 4.53, false);
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 16, 1, false, 0, Math.PI), teal);
  arch.rotation.x = Math.PI / 2; arch.rotation.z = Math.PI; arch.position.set(px, base + 3.9, pz + 4.53); group.add(arch);
  for (const sx of [-3.3, 3.3]) box(1.3, 2.8, 0.3, teal, px + sx, base + 1.85, pz + 4.53, false);
  // roof balustrade
  box(13.4, 0.55, 0.26, cream, px, base + 8.75, pz + 4.45);
  box(13.4, 0.55, 0.26, cream, px, base + 8.75, pz - 4.45);
  for (const sx of [-1, 1]) box(0.26, 0.55, 9.1, cream, px + sx * 6.55, base + 8.75, pz);
  // central drum, dome and finial
  cyl(2.7, 2.9, 1.5, 16, cream, px, base + 9.6, pz);
  dome(2.75, rose, px, base + 10.35, pz, 1.08);
  cyl(0.1, 0.16, 1.7, 8, gold, px, base + 13.7, pz);
  dome(0.34, gold, px, base + 13.0, pz);
  // corner chhatris
  for (const [sx, sz] of [[-7.2, -5.1], [7.2, -5.1], [-7.2, 5.1], [7.2, 5.1]]) {
    const tx = px + sx, tz = pz + sz, top = base + 10.6;
    cyl(0.95, 1.0, 0.8, 12, cream, tx, top + 0.4, tz);
    dome(1.0, rose, tx, top + 0.85, tz, 1.0);
    cyl(0.06, 0.08, 0.8, 6, gold, tx, top + 2.15, tz);
  }
  // flag pole with national flag
  cyl(0.07, 0.09, 5.8, 8, gold, px - 1.8, base + 13.2, pz - 2.6);
  const flagMat = new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.9 });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.25, 6, 1), flagMat);
  flag.position.set(px - 0.8, base + 15.4, pz - 2.6); flag.rotation.y = 0.25; flag.castShadow = true; group.add(flag);
  world.__flag = flag;

  // ----- Riverside ghat pavilion near Padma bridge -----
  const gx = 19, gz = 3.5;
  box(6.5, 0.5, 4.2, cream, gx, 0.55, gz, false);
  for (const sx of [-2.7, 2.7]) for (const sz of [-1.5, 1.5]) cyl(0.17, 0.2, 3.1, 8, brick, gx + sx, 2.3, gz + sz);
  const pavRoof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.1, 4), brick); pavRoof.position.set(gx, 4.9, gz); pavRoof.rotation.y = Math.PI / 4; pavRoof.castShadow = true; group.add(pavRoof);
  dome(0.4, gold, gx, 6.15, gz);
}
