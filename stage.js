// Stage: renderer, sky, lighting, clouds and ambient motion for FREEFIRE BANGLADESH.
import * as THREE from './vendor/three.module.js';
import { buildWorldGroup } from './worldbuilder.js';
import { makeCanvasTexture, rngFrom, TAU } from './gfx-utils.js';

export function createStage(canvas) {
  const isMobile = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth < 820;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 620);
  camera.rotation.order = 'YXZ';

  // Painterly sky gradient
  const skyTex = makeCanvasTexture(512, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#4f7f9f');
    g.addColorStop(0.34, '#86afb9');
    g.addColorStop(0.58, '#cfd5b3');
    g.addColorStop(0.78, '#efd3a4');
    g.addColorStop(1.0, '#e9b987');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // soft high clouds
    const rng = rngFrom(88);
    for (let i = 0; i < 26; i++) {
      const x = rng() * w, y = 50 + rng() * 210, rx = 40 + rng() * 90, ry = 5 + rng() * 12;
      ctx.globalAlpha = 0.06 + rng() * 0.10; ctx.fillStyle = '#fff5e2';
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
  scene.background = skyTex;
  scene.fog = new THREE.FogExp2('#bccbb5', 0.0046);

  // Lights
  const hemi = new THREE.HemisphereLight('#e8f4ef', '#3d4a2c', 1.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffe4b8', 3.1);
  sun.position.set(-72, 108, 46);
  sun.target.position.set(0, 0, -4);
  sun.castShadow = true;
  const sm = isMobile ? 1024 : 2048;
  sun.shadow.mapSize.set(sm, sm);
  sun.shadow.camera.left = -125; sun.shadow.camera.right = 125; sun.shadow.camera.top = 125; sun.shadow.camera.bottom = -125;
  sun.shadow.camera.near = 20; sun.shadow.camera.far = 300;
  sun.shadow.bias = -0.0007; sun.shadow.normalBias = 0.06;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight('#9dc5d8', 0.55);
  fill.position.set(80, 50, -70);
  scene.add(fill);

  // Sun glow sprite on the horizon
  const glowTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,247,220,1)'); g.addColorStop(0.12, 'rgba(255,231,176,0.95)');
    g.addColorStop(0.32, 'rgba(255,190,120,0.36)'); g.addColorStop(1, 'rgba(255,170,95,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, depthTest: true, fog: false, toneMapped: false, blending: THREE.AdditiveBlending }));
  glow.position.set(-255, 150, 120); glow.scale.set(190, 190, 1); scene.add(glow);

  // Stylised drifting clouds
  const cloudGroup = new THREE.Group(); scene.add(cloudGroup);
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#fff6e6', roughness: 1, transparent: true, opacity: 0.9, emissive: '#c8a887', emissiveIntensity: 0.16 });
  const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
  const clouds = [];
  const crng = rngFrom(5501);
  for (let i = 0; i < 13; i++) {
    const c = new THREE.Group();
    const blobs = 3 + Math.floor(crng() * 3);
    for (let b = 0; b < blobs; b++) {
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      m.position.set((b - blobs / 2) * 0.95 + crng() * 0.4, crng() * 0.35, crng() * 0.6 - 0.3);
      m.scale.set(1.1 + crng() * 0.8, 0.42 + crng() * 0.28, 0.7 + crng() * 0.4);
      c.add(m);
    }
    const a = (i / 13) * TAU + crng() * 0.4, rad = 125 + crng() * 110;
    c.position.set(Math.cos(a) * rad, 44 + crng() * 24, Math.sin(a) * rad);
    const s = 5 + crng() * 7; c.scale.set(s, s, s); c.rotation.y = crng() * TAU;
    cloudGroup.add(c); clouds.push({ obj: c, speed: 0.5 + crng() * 0.7, base: c.position.clone() });
  }

  let current = null;
  function removeWorld() {
    if (!current) return;
    scene.remove(current.group);
    current.dispose?.();
    current = null;
  }
  function addWorld(world, opts = {}) {
    removeWorld();
    const built = buildWorldGroup(world, opts);
    scene.add(built.group);
    current = built;
    return built;
  }
  function updateAmbient(time, dt) {
    for (const c of clouds) {
      c.obj.position.x = c.base.x + time * c.speed * 0.55;
      if (c.obj.position.x > 260) c.obj.position.x = -260;
      c.obj.position.y = c.base.y + Math.sin(time * 0.12 + c.base.z) * 0.8;
    }
    current?.tickAmbient?.(time, dt);
    glow.material.opacity = 0.9 + Math.sin(time * 0.6) * 0.06;
  }
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75));
  }
  // Hero / lobby orbit camera: looks across the delta so the map sits mostly on the right.
  const MENU_TARGET = new THREE.Vector3(-34, 2, -8);
  function menuCamera(time, instant = false) {
    const a = 0.60 + Math.sin(time * 0.045) * 0.085;
    const radius = 124, height = 60 + Math.sin(time * 0.07) * 2.2;
    camera.fov = 44; camera.updateProjectionMatrix();
    camera.position.set(MENU_TARGET.x + Math.sin(a) * radius, height, MENU_TARGET.z + Math.cos(a) * radius);
    camera.lookAt(MENU_TARGET.x, 1, MENU_TARGET.z);
    camera.rotation.order = 'YXZ';
  }
  return { renderer, scene, camera, sun, hemi, fill, addWorld, removeWorld, updateAmbient, resize, menuCamera, get current() { return current; }, isMobile };
}
