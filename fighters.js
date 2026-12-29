// Original fighter models (local hero + instanced remote fighters + enemy markers) and Delta jeeps.
import * as THREE from './vendor/three.module.js';
import { SKINS } from './map.js';

const TAU = Math.PI * 2;
const SKIN_TONES = ['#bb7d55', '#a96b46', '#c88f68', '#9a603e', '#b47650', '#cf9670'];
const std = (color, roughness = 0.82, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const shadeColor = (hex, f) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString();

export function buildLocalFighter(skinIdx) {
  const skin = SKINS[((skinIdx | 0) + SKINS.length) % SKINS.length];
  const root = new THREE.Group();
  const shirt = std(skin.shirt, 0.86), pants = std(skin.pants, 0.9), accent = std(skin.accent, 0.72), helmetM = std(skin.helmet, 0.62, 0.12);
  const armor = std(shadeColor(skin.shirt, 0.62), 0.7, 0.08), skinM = std('#bc7e56', 0.85), dark = std('#242a25', 0.55, 0.35), boot = std('#2b2c27', 0.9);
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = false; parent.add(m); return m; };

  const upper = new THREE.Group(); root.add(upper);
  // torso, armor vest, belt, backpack, shoulder pads
  add(upper, new THREE.CapsuleGeometry(0.34, 0.56, 4, 10), shirt, 0, 1.42, 0);
  const vest = add(upper, new THREE.BoxGeometry(0.63, 0.5, 0.44), armor, 0, 1.44, -0.015);
  add(upper, new THREE.BoxGeometry(0.16, 0.14, 0.06), accent, -0.17, 1.36, -0.25, false);
  add(upper, new THREE.BoxGeometry(0.16, 0.14, 0.06), accent, 0.17, 1.36, -0.25, false);
  add(upper, new THREE.BoxGeometry(0.68, 0.1, 0.42), dark, 0, 1.07, 0);
  add(upper, new THREE.BoxGeometry(0.5, 0.54, 0.26), accent, 0, 1.5, 0.3);
  add(upper, new THREE.BoxGeometry(0.3, 0.18, 0.08), armor, 0, 1.36, 0.44);
  for (const sx of [-1, 1]) {
    const pad = add(upper, new THREE.SphereGeometry(0.18, 10, 8), accent, sx * 0.43, 1.69, 0); pad.scale.set(1, 0.78, 1);
  }

  // legs (pivot at hip)
  const makeLeg = (sx) => {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.19, 1.04, 0); root.add(pivot);
    add(pivot, new THREE.BoxGeometry(0.245, 0.86, 0.29), pants, 0, -0.43, 0);
    add(pivot, new THREE.BoxGeometry(0.27, 0.14, 0.32), armor, 0, -0.2, 0);
    add(pivot, new THREE.BoxGeometry(0.27, 0.2, 0.42), boot, 0, -0.9, -0.055);
    return pivot;
  };
  const legL = makeLeg(-1), legR = makeLeg(1);

  // arms (pivot at shoulder)
  const makeArm = (sx) => {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.46, 1.66, 0); root.add(pivot);
    add(pivot, new THREE.BoxGeometry(0.19, 0.36, 0.21), shirt, 0, -0.17, 0);
    add(pivot, new THREE.BoxGeometry(0.165, 0.34, 0.18), skinM, 0, -0.49, 0);
    add(pivot, new THREE.SphereGeometry(0.105, 8, 6), skinM, 0, -0.67, 0);
    add(pivot, new THREE.BoxGeometry(0.2, 0.09, 0.22), accent, 0, -0.36, 0, false);
    return pivot;
  };
  const armL = makeArm(-1), armR = makeArm(1);
  armL.rotation.set(1.02, 0, -0.52);
  armR.rotation.set(1.14, 0, 0.1);

  // head + face + outfit headwear
  const head = new THREE.Group(); head.position.set(0, 2.09, 0); root.add(head);
  add(head, new THREE.SphereGeometry(0.255, 14, 10), skinM, 0, 0, 0);
  add(head, new THREE.SphereGeometry(0.262, 12, 8), std('#2a231d', 0.95), 0, 0.03, 0.035).scale.set(0.99, 0.95, 0.92);
  add(head, new THREE.BoxGeometry(0.33, 0.085, 0.06), dark, 0, 0.04, -0.225, false);
  add(head, new THREE.BoxGeometry(0.07, 0.09, 0.06), std('#1b1f1c', 0.5, 0.3), 0, -0.08, -0.255, false);
  if (skin.style === 'helmet') {
    const helm = add(head, new THREE.SphereGeometry(0.3, 12, 8, 0, TAU, 0, Math.PI * 0.56), helmetM, 0, 0.06, 0);
    helm.scale.set(1, 0.95, 1.06);
    add(head, new THREE.BoxGeometry(0.52, 0.055, 0.2), helmetM, 0, 0.075, -0.27);
    add(head, new THREE.BoxGeometry(0.09, 0.07, 0.56), accent, 0, 0.33, 0, false);
  } else if (skin.style === 'cap') {
    add(head, new THREE.SphereGeometry(0.285, 12, 7, 0, TAU, 0, Math.PI * 0.5), helmetM, 0, 0.07, 0);
    add(head, new THREE.BoxGeometry(0.44, 0.045, 0.28), helmetM, 0, 0.11, -0.29);
    add(head, new THREE.BoxGeometry(0.12, 0.06, 0.03), accent, 0, 0.16, -0.285, false);
  } else {
    add(head, new THREE.SphereGeometry(0.285, 12, 7, 0, TAU, 0, Math.PI * 0.48), accent, 0, 0.055, 0);
    add(head, new THREE.BoxGeometry(0.42, 0.075, 0.07), accent, 0, 0.06, 0.26);
    add(head, new THREE.BoxGeometry(0.1, 0.24, 0.05), accent, 0.1, -0.05, 0.31).rotation.x = 0.35;
  }

  // rifle held forward in both hands
  const gun = new THREE.Group(); gun.position.set(0.22, 1.56, -0.32); root.add(gun);
  add(gun, new THREE.BoxGeometry(0.1, 0.15, 0.62), dark, 0, 0, -0.2);
  add(gun, new THREE.BoxGeometry(0.11, 0.17, 0.28), std('#3c3a31', 0.8), 0, -0.025, 0.2);
  add(gun, new THREE.CylinderGeometry(0.028, 0.028, 0.46, 7), std('#1f2421', 0.45, 0.5), 0, 0.025, -0.68).rotation.x = Math.PI / 2;
  add(gun, new THREE.BoxGeometry(0.07, 0.25, 0.12), std('#2b2f2a', 0.6, 0.25), 0, -0.17, -0.16).rotation.x = 0.22;
  add(gun, new THREE.BoxGeometry(0.055, 0.11, 0.56), accent, 0, 0.1, -0.22, false);
  add(gun, new THREE.BoxGeometry(0.045, 0.12, 0.08), dark, 0, 0.14, -0.5, false);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.025, -0.95); gun.add(muzzle);

  return { root, parts: { upper, legL, legR, armL, armR, armR0: armR.rotation.x, head, gun, muzzle, vest }, skin };
}

export function createFighterSystem(scene, meta, localId, localSkin) {
  const group = new THREE.Group(); group.name = 'fighters'; scene.add(group);
  const local = buildLocalFighter(localSkin); scene.add(local.root); local.root.visible = false;

  // instanced remote humans (one slot per player id, local slot hidden)
  const torsoGeo = new THREE.CapsuleGeometry(0.34, 0.58, 4, 8); torsoGeo.translate(0, 1.36, 0);
  const legGeo = new THREE.BoxGeometry(0.62, 0.82, 0.35); legGeo.translate(0, 0.41, 0);
  const headGeo = new THREE.SphereGeometry(0.255, 10, 7); headGeo.translate(0, 2.08, 0);
  const helmGeo = new THREE.SphereGeometry(0.3, 10, 6, 0, TAU, 0, Math.PI * 0.57); helmGeo.translate(0, 2.12, 0);
  const gunGeo = new THREE.BoxGeometry(0.12, 0.14, 0.92); gunGeo.translate(0.27, 1.42, -0.42);
  const packGeo = new THREE.BoxGeometry(0.46, 0.5, 0.24); packGeo.translate(0, 1.48, 0.3);
  const white = () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 });
  const parts = {
    legs: new THREE.InstancedMesh(legGeo, white(), 50),
    torso: new THREE.InstancedMesh(torsoGeo, white(), 50),
    pack: new THREE.InstancedMesh(packGeo, white(), 50),
    head: new THREE.InstancedMesh(headGeo, white(), 50),
    helm: new THREE.InstancedMesh(helmGeo, white(), 50),
    gun: new THREE.InstancedMesh(gunGeo, std('#262b27', 0.55, 0.3), 50),
  };
  const arrowGeo = new THREE.ConeGeometry(0.16, 0.36, 4); arrowGeo.rotateX(Math.PI);
  const arrows = new THREE.InstancedMesh(arrowGeo, new THREE.MeshBasicMaterial({ color: '#ff7757', toneMapped: false, fog: false }), 50);
  arrows.frustumCulled = false; group.add(arrows);

  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const k in parts) {
    const m = parts[k]; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false;
    m.castShadow = k === 'legs' || k === 'torso' || k === 'head' || k === 'pack';
    for (let i = 0; i < 50; i++) { m.setMatrixAt(i, hidden); m.setColorAt(i, new THREE.Color('#ffffff')); }
    group.add(m);
  }
  arrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < 50; i++) arrows.setMatrixAt(i, hidden);
  const shadowless = new Set(['gun', 'pack']);
  for (const p of meta) {
    if (p.id === localId) continue;
    const s = SKINS[((p.skin | 0) + SKINS.length) % SKINS.length];
    parts.legs.setColorAt(p.id, new THREE.Color(s.pants));
    parts.torso.setColorAt(p.id, new THREE.Color(s.shirt));
    parts.pack.setColorAt(p.id, new THREE.Color(s.accent));
    parts.helm.setColorAt(p.id, new THREE.Color(s.helmet));
    parts.head.setColorAt(p.id, new THREE.Color(SKIN_TONES[p.id % SKIN_TONES.length]));
  }
  for (const k in parts) if (parts[k].instanceColor) parts[k].instanceColor.needsUpdate = true;

  const dummy = new THREE.Object3D();
  const state = { phase: 0, recoil: 0, stepTime: 0, walkAmt: 0, localYaw: 0 };
  const vec = new THREE.Vector3();

  function update(dt, time, entities, localYaw, localDriving, localGrounded, localSprint) {
    const k = 1 - Math.exp(-dt * 17);
    // smooth every entity toward its authoritative target
    for (const e of entities.values()) {
      if (!e.init) { e.rx = e.tx; e.ry = e.ty; e.rz = e.tz; e.ryaw = e.tyaw; e.init = true; }
      e.rx += (e.tx - e.rx) * k; e.ry += (e.ty - e.ry) * k; e.rz += (e.tz - e.rz) * k;
      let dy = e.tyaw - e.ryaw; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
      e.ryaw += dy * k;
    }
    const me = entities.get(localId);
    // ---------------- local hero ----------------
    if (me && me.alive && !localDriving) {
      local.root.visible = true;
      const dx = me.rx - state.lastX, dz = me.rz - state.lastZ;
      const moved = state.hasLast ? Math.hypot(dx, dz) / Math.max(dt, 0.001) : 0;
      state.lastX = me.rx; state.lastZ = me.rz; state.hasLast = true;
      const walkTarget = Math.min(1, moved / 4.2);
      state.walkAmt += (walkTarget - state.walkAmt) * Math.min(1, dt * 10);
      const wa = state.walkAmt;
      state.phase += dt * (7.6 + (localSprint ? 3.6 : 0)) * (0.25 + wa);
      state.recoil = Math.max(0, state.recoil - dt * 7.5);
      local.root.position.set(me.rx, me.ry, me.rz);
      local.root.rotation.y = localYaw;
      const p = local.parts;
      if (!localGrounded) {
        p.legL.rotation.x = -0.42; p.legR.rotation.x = 0.36;
        p.armL.rotation.x = 0.85; p.armR.rotation.x = 1.0 - state.recoil * 0.14;
      } else {
        const sw = Math.sin(state.phase) * 0.78 * wa;
        p.legL.rotation.x = sw; p.legR.rotation.x = -sw;
        p.armL.rotation.x = 1.02 - sw * 0.22;
        p.armR.rotation.x = 1.14 + sw * 0.1 - state.recoil * 0.2;
      }
      p.upper.position.y = Math.abs(Math.sin(state.phase)) * 0.045 * wa + Math.sin(time * 1.8) * 0.008 * (1 - wa);
      p.upper.rotation.x = -0.045 * wa - state.recoil * 0.035;
      p.upper.rotation.z = Math.sin(state.phase) * 0.028 * wa;
      p.head.rotation.x = -p.upper.rotation.x * 0.9;
      p.gun.position.z = -0.32 + state.recoil * 0.11;
      p.gun.rotation.x = state.recoil * 0.09;
      // subtle footstep dust handled in game.js through muzzle-free effects
    } else if (!me || !me.alive) {
      local.root.visible = false; state.hasLast = false;
    } else {
      local.root.visible = false; state.lastX = me.rx; state.lastZ = me.rz; state.hasLast = true; state.walkAmt = 0; state.phase = 0;
    }

    // ---------------- remote fighters ----------------
    for (const key in parts) { parts[key].instanceMatrix.needsUpdate = true; }
    let arrowDirty = false;
    for (let i = 0; i < 50; i++) {
      const e = entities.get(i);
      let show = false;
      if (e && e.alive && i !== localId && !e.veh && e.init) {
        show = true;
        const bob = Math.abs(Math.sin(time * 6.5 + i * 1.7)) * 0.035 * (e.moving ? 1 : 0);
        dummy.position.set(e.rx, e.ry + bob, e.rz);
        dummy.rotation.set(0, e.ryaw, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        parts.legs.setMatrixAt(i, dummy.matrix);
        parts.torso.setMatrixAt(i, dummy.matrix);
        parts.pack.setMatrixAt(i, dummy.matrix);
        parts.head.setMatrixAt(i, dummy.matrix);
        parts.helm.setMatrixAt(i, dummy.matrix);
        parts.gun.setMatrixAt(i, dummy.matrix);
        // enemy marker floating above
        const dist = me ? Math.hypot(e.rx - me.rx, e.rz - me.rz) : 99;
        if (dist < 62) {
          dummy.position.set(e.rx, e.ry + 2.95 + Math.sin(time * 3 + i) * 0.07, e.rz);
          dummy.rotation.set(0, time * 1.4 + i, 0); dummy.scale.setScalar(dist < 25 ? 1.15 : 0.9); dummy.updateMatrix();
          arrows.setMatrixAt(i, dummy.matrix); arrowDirty = true;
        }
      }
      if (!show) {
        parts.legs.setMatrixAt(i, hidden); parts.torso.setMatrixAt(i, hidden); parts.pack.setMatrixAt(i, hidden);
        parts.head.setMatrixAt(i, hidden); parts.helm.setMatrixAt(i, hidden); parts.gun.setMatrixAt(i, hidden);
      }
      if (!arrowDirty) { arrows.setMatrixAt(i, hidden); }
    }
    // reset arrows for entities no longer marked (cheap full pass)
    for (let i = 0; i < 50; i++) {
      const e = entities.get(i);
      const show = e && e.alive && i !== localId && !e.veh && e.init && me && Math.hypot(e.rx - me.rx, e.rz - me.rz) < 62;
      if (!show) arrows.setMatrixAt(i, hidden);
    }
    arrows.instanceMatrix.needsUpdate = true;
  }

  function kick() { state.recoil = 1; }
  function muzzleWorld(out) { local.root.updateMatrixWorld(true); return local.muzzle.getWorldPosition(out); }
  function dispose() { scene.remove(group); scene.remove(local.root); group.traverse((o) => { o.geometry?.dispose?.(); }); }

  return { group, local, parts, arrows, update, kick, muzzleWorld, dispose, state };
}

function flagTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 40; const x = c.getContext('2d');
  x.fillStyle = '#0d7a45'; x.fillRect(0, 0, 64, 40); x.fillStyle = '#e23b3b'; x.beginPath(); x.arc(27, 20, 11, 0, TAU); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createJeep(color = '#c9a24b') {
  const g = new THREE.Group();
  const body = std(color, 0.5, 0.28), dark = std('#282c29', 0.58, 0.35), cream = std('#eadcbd', 0.82), glass = new THREE.MeshStandardMaterial({ color: '#a8d3d6', roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.72 });
  const lightM = new THREE.MeshStandardMaterial({ color: '#fff2c8', emissive: '#ffd373', emissiveIntensity: 1.0, roughness: 0.3 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  // chassis + body panels (front = -Z)
  add(new THREE.BoxGeometry(1.86, 0.5, 4.2), body, 0, 0.82, 0);
  add(new THREE.BoxGeometry(1.78, 0.34, 1.34), body, 0, 1.19, -1.36);
  add(new THREE.BoxGeometry(1.9, 0.16, 0.26), dark, 0, 0.72, -2.14);
  add(new THREE.BoxGeometry(1.9, 0.16, 0.26), dark, 0, 0.72, 2.14);
  add(new THREE.BoxGeometry(1.78, 0.36, 0.16), body, 0, 1.16, 2.05);
  // cabin sides + pillars
  for (const sx of [-0.86, 0.86]) {
    add(new THREE.BoxGeometry(0.11, 0.72, 1.95), body, sx, 1.5, 0.28);
    add(new THREE.BoxGeometry(0.13, 0.62, 0.14), dark, sx, 1.62, -0.68);
    add(new THREE.BoxGeometry(0.13, 0.62, 0.14), dark, sx, 1.62, 0.6);
    add(new THREE.BoxGeometry(0.13, 0.62, 0.14), dark, sx, 1.62, 1.22);
    add(new THREE.BoxGeometry(0.05, 0.42, 0.7), glass, sx * 1.005, 1.63, -0.05, 0, 0, 0, false);
    add(new THREE.BoxGeometry(0.05, 0.42, 0.5), glass, sx * 1.005, 1.63, 0.92, 0, 0, 0, false);
  }
  // windshield and roof
  add(new THREE.BoxGeometry(1.62, 0.62, 0.06), glass, 0, 1.64, -0.72, -0.2, 0, 0, false);
  add(new THREE.BoxGeometry(1.82, 0.13, 2.05), cream, 0, 2.02, 0.3);
  add(new THREE.BoxGeometry(1.84, 0.07, 0.12), accentBar(color), 0, 2.1, -0.68);
  // interior seats / dashboard
  add(new THREE.BoxGeometry(1.55, 0.2, 0.22), dark, 0, 1.46, -0.4);
  for (const sx of [-0.42, 0.42]) { add(new THREE.BoxGeometry(0.55, 0.62, 0.5), std('#4f4133', 0.9), sx, 1.45, 0.25); add(new THREE.BoxGeometry(0.55, 0.55, 0.16), std('#4f4133', 0.9), sx, 1.72, 0.52); }
  // roof rack + crates + spare wheel
  add(new THREE.BoxGeometry(1.5, 0.07, 1.3), dark, 0, 2.13, 0.35);
  add(new THREE.BoxGeometry(0.56, 0.38, 0.56), std('#8b6b48', 0.9), -0.4, 2.36, 0.25);
  add(new THREE.BoxGeometry(0.62, 0.28, 0.5), std('#5d7c66', 0.85), 0.38, 2.31, 0.46);
  add(new THREE.CylinderGeometry(0.42, 0.42, 0.2, 14), dark, 0, 1.42, 2.3, Math.PI / 2, 0, 0);
  // wheels
  const wheels = [];
  for (const sx of [-0.96, 0.96]) for (const sz of [-1.34, 1.36]) {
    const w = add(new THREE.CylinderGeometry(0.5, 0.5, 0.36, 16), std('#202422', 0.92), sx, 0.5, sz, 0, 0, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.25, 0.25, 0.38, 10), cream, sx, 0.5, sz, 0, 0, Math.PI / 2, false);
    wheels.push(w);
  }
  // lights & bumper guards
  for (const sx of [-0.58, 0.58]) { add(new THREE.CylinderGeometry(0.19, 0.19, 0.09, 12), lightM, sx, 1.16, -2.04, Math.PI / 2, 0, 0, false); add(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 12), std('#b93a32', 0.4, 0.2), sx, 1.16, 2.14, Math.PI / 2, 0, 0, false); }
  add(new THREE.BoxGeometry(1.9, 0.1, 0.1), dark, 0, 0.56, -2.18);
  // flag pole + pennant
  add(new THREE.CylinderGeometry(0.025, 0.03, 1.2, 6), dark, 0.82, 2.6, 1.15, 0, 0, 0, false);
  const flag = add(new THREE.PlaneGeometry(0.62, 0.38), new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.9 }), 0.5, 2.94, 1.15, 0, 0, 0, false);
  g.userData.wheels = wheels; g.userData.flag = flag;
  g.scale.setScalar(1.04);
  return g;
}
function accentBar(color) { return std(shadeColor(color, 0.65), 0.6, 0.3); }
