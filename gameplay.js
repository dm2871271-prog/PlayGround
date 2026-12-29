// In-match client runtime: inputs, third-person camera, server snapshot interpolation,
// vehicles, tracers, minimap, HUD and adaptive mobile controls.
import * as THREE from './vendor/three.module.js';
import { generateWorld, SKINS, heightAt } from './map.js';
import { createFighterSystem, createJeep } from './fighters.js';
import { makeCanvasTexture } from './gfx-utils.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const mmss = (sec) => { sec = Math.max(0, Math.ceil(sec)); return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; };

export class MatchRuntime {
  constructor({ stage, canvas, msg, profile, send, t, getLang, onLeave, onToast }) {
    this.stage = stage; this.canvas = canvas; this.send = send; this.t = t; this.getLang = getLang; this.onLeave = onLeave; this.onToast = onToast;
    this.msg = msg; this.you = msg.you; this.active = true; this.over = false; this.seq = 0; this.inputAcc = 0;
    this.meta = new Map(msg.players.map((p) => [p.id, p]));
    this.world = generateWorld(msg.seed);
    this.startedAt = msg.startedAt || Date.now();
    this.built = stage.addWorld(this.world, { labels: false });

    // fighters
    const mySkin = (this.meta.get(this.you) || { skin: profile.skin || 0 }).skin;
    this.fsys = createFighterSystem(stage.scene, msg.players, this.you, mySkin);
    this.entities = new Map();
    for (const p of msg.players) this.entities.set(p.id, { id: p.id, alive: false, tx: 0, ty: 0, tz: 0, tyaw: 0, rx: 0, ry: 0, rz: 0, ryaw: 0, hp: 100, veh: false, moving: false, init: false });
    this.local = { id: this.you, x: 0, z: 0, y: 0, hp: 100, ammo: 30, reloading: false, vehId: null, alive: true };
    this.zone = { r: msg.zone?.r ?? 114, nextR: msg.zone?.nextR ?? 86, phase: 'wait', rem: msg.zone?.remaining ?? 20, stage: 1 };
    this.alive = 50; this.kills = 0; this.first = true; this.camInit = false;

    // vehicles
    this.vehGroup = new THREE.Group(); stage.scene.add(this.vehGroup);
    this.vehicles = new Map();
    for (const v of msg.vehicles) {
      const mesh = createJeep(v.color);
      const y = heightAt(v.x, v.z);
      mesh.position.set(v.x, y, v.z); mesh.rotation.y = v.yaw; this.vehGroup.add(mesh);
      this.vehicles.set(v.id, { ...v, mesh, tx: v.x, tz: v.z, tyaw: v.yaw, rx: v.x, rz: v.z, ryaw: v.yaw, driver: -1, baseY: y });
    }

    // effects
    this.fxGroup = new THREE.Group(); stage.scene.add(this.fxGroup);
    this.tracers = []; this.flashes = [];
    const flashTex = makeCanvasTexture(64, 64, (ctx, w, h) => { const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.3, 'rgba(255,205,110,0.9)'); g.addColorStop(1, 'rgba(255,160,60,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); });
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffe2a0' }));
      sp.visible = false; sp.scale.setScalar(1.6); this.fxGroup.add(sp); this.flashes.push({ sp, expire: 0 });
    }
    const tracerMat = () => new THREE.LineBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false });

    // input state
    this.view = { yaw: 0, pitch: 0.055 };
    this.keys = {}; this.joy = { x: 0, y: 0 }; this.firing = false; this.jumpQueued = false; this.dragLook = false; this.lookId = null; this.stickId = null; this.fireId = null;
    this.cameraPos = new THREE.Vector3(); this.shake = 0; this.muzzleVec = new THREE.Vector3(); this.tmpV = new THREE.Vector3();

    // timing markers
    this.hitUntil = 0; this.hurtUntil = 0; this.bannerUntil = 0; this.toastUntil = 0; this.lastMini = 0; this.feedPrune = 0;
    this.cache = {}; this.lastHp = -1; this.lastAmmo = -1; this.lastReload = null; this.lastPrompt = null; this.lastHint = '';

    // DOM refs
    this.el = {
      alive: $('alive'), kills: $('kills'), zonetime: $('zonetime'), zoneinfo: $('zoneinfo'), zonebox: $('zonebox'), zonealert: $('zonealert'), zonevignette: $('zonevignette'),
      ammo: $('ammo'), reload: $('reloadstate'), hpbar: $('hpbar'), hpwrap: $('hpbarwrap'), hptext: $('hptext'), hit: $('hitmarker'), banner: $('killbanner'), bannerName: $('killbannerName'), bannerSub: $('killbannerSub'),
      hurt: $('hurt'), gametoast: $('gametoast'), feed: $('feed'), vehprompt: $('vehprompt'), vehtext: $('vehtext'), hint: $('hint'), leave: $('leave'),
      minimap: $('minimap'), mapname: $('mapname'), stick: $('stick'), knob: $('knob'), fire: $('fire'), jump: $('jump'), car: $('car'),
    };
    this.mctx = this.el.minimap.getContext('2d');
    this.el.feed.innerHTML = ''; this.el.kills.textContent = '0'; this.el.alive.textContent = '50';
    for (const k of ['hit', 'banner', 'hurt', 'zonealert', 'zonevignette', 'gametoast']) this.el[k].classList.remove('show');
    this.el.hit.classList.remove('kill');
    this.el.zonebox.classList.remove('shrink', 'danger');
    this.el.mapname.textContent = this.t('mapName');
    this._buildMiniStatic();

    // camera setup for third person
    stage.camera.fov = stage.isMobile ? 68 : 62; stage.camera.updateProjectionMatrix();

    // events
    this._bound = []; this._bind();
    this._updateHud(performance.now(), true);
  }

  _on(target, type, fn, opts) { target.addEventListener(type, fn, opts); this._bound.push([target, type, fn, opts]); }

  _bind() {
    const canvas = this.canvas;
    this._on(window, 'keydown', (e) => {
      if (!this.active) return;
      const c = e.code;
      if (c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
      if (c === 'Space') this.jumpQueued = true;
      if (c === 'KeyE' && !e.repeat) this.send({ t: 'vehicle' });
      if (c === 'Escape' && document.pointerLockElement === canvas) document.exitPointerLock?.();
      this.keys[c] = true;
    });
    this._on(window, 'keyup', (e) => { this.keys[e.code] = false; });
    this._on(window, 'blur', () => { this.keys = {}; this.firing = false; this.dragLook = false; this.jumpQueued = false; });
    this._on(window, 'mousedown', (e) => {
      if (!this.active || e.button !== 0) return;
      if (e.target !== canvas && document.pointerLockElement !== canvas) return;
      if (document.pointerLockElement !== canvas && canvas.requestPointerLock) { try { const p = canvas.requestPointerLock(); p?.catch?.(() => {}); } catch { /* drag fallback */ } }
      this.firing = true; this.dragLook = true; this.lastMx = e.clientX; this.lastMy = e.clientY;
    });
    this._on(window, 'mousemove', (e) => {
      if (!this.active) return;
      if (document.pointerLockElement === canvas) this._look(e.movementX || 0, e.movementY || 0, 0.0023, 0.0020);
      else if (this.dragLook) { this._look(e.clientX - this.lastMx, e.clientY - this.lastMy, 0.0034, 0.0028); this.lastMx = e.clientX; this.lastMy = e.clientY; }
    });
    this._on(window, 'mouseup', () => { this.firing = false; this.dragLook = false; });
    this._on(canvas, 'contextmenu', (e) => e.preventDefault());
    this._on(document, 'pointerlockchange', () => { if (document.pointerLockElement !== canvas) this.dragLook = false; });

    // touch look (drag anywhere on the 3D view)
    this._on(canvas, 'pointerdown', (e) => {
      if (!this.active || e.pointerType === 'mouse') return;
      this.lookId = e.pointerId; this.lookX = e.clientX; this.lookY = e.clientY;
    });
    this._on(window, 'pointermove', (e) => {
      if (!this.active || e.pointerId !== this.lookId) return;
      const dx = e.clientX - this.lookX, dy = e.clientY - this.lookY; this.lookX = e.clientX; this.lookY = e.clientY;
      this._look(dx, dy, 0.0046, 0.0038);
    });
    const endLook = (e) => { if (e.pointerId === this.lookId) this.lookId = null; };
    this._on(window, 'pointerup', endLook); this._on(window, 'pointercancel', endLook);

    // mobile joystick
    const stick = this.el.stick, knob = this.el.knob;
    const stickMove = (e) => {
      if (e.pointerId !== this.stickId) return;
      const r = stick.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = e.clientX - cx, dy = e.clientY - cy; const maxR = r.width * 0.31; const len = Math.hypot(dx, dy);
      if (len > maxR) { dx *= maxR / len; dy *= maxR / len; }
      this.joy.x = dx / maxR; this.joy.y = -dy / maxR;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const stickEnd = (e) => { if (e.pointerId !== this.stickId) return; this.stickId = null; this.joy.x = 0; this.joy.y = 0; knob.style.transform = ''; };
    this._on(stick, 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.stickId = e.pointerId; try { stick.setPointerCapture(e.pointerId); } catch {} stickMove(e); });
    this._on(stick, 'pointermove', stickMove);
    this._on(stick, 'pointerup', stickEnd); this._on(stick, 'pointercancel', stickEnd); this._on(stick, 'lostpointercapture', stickEnd);

    // fire button
    const fire = this.el.fire;
    this._on(fire, 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.fireId = e.pointerId; this.firing = true; fire.classList.add('down'); try { fire.setPointerCapture(e.pointerId); } catch {} });
    const fireEnd = (e) => { if (this.fireId !== null && e.pointerId !== this.fireId) return; this.fireId = null; this.firing = false; fire.classList.remove('down'); };
    this._on(fire, 'pointerup', fireEnd); this._on(fire, 'pointercancel', fireEnd); this._on(fire, 'lostpointercapture', fireEnd);
    this._on(this.el.jump, 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.jumpQueued = true; });
    this._on(this.el.car, 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.send({ t: 'vehicle' }); });
    this._on(this.el.leave, 'click', (e) => { e.stopPropagation(); if (this.active && !this.over) this.onLeave(); });
  }

  _look(dx, dy, sx, sy) {
    this.view.yaw -= dx * sx;
    this.view.pitch = clamp(this.view.pitch - dy * sy, -0.52, 0.62);
    if (this.view.yaw > Math.PI) this.view.yaw -= TAU; else if (this.view.yaw < -Math.PI) this.view.yaw += TAU;
  }

  _sendInput() {
    if (this.over || !this.active) return;
    const k = this.keys, j = this.joy;
    let fwd = ((k.KeyW || k.ArrowUp) ? 1 : 0) - ((k.KeyS || k.ArrowDown) ? 1 : 0) + j.y;
    let strafe = ((k.KeyD || k.ArrowRight) ? 1 : 0) - ((k.KeyA || k.ArrowLeft) ? 1 : 0) + j.x;
    const mag = Math.hypot(fwd, strafe); if (mag > 1) { fwd /= mag; strafe /= mag; }
    const yaw = this.view.yaw, pitch = this.view.pitch;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const sprint = !!(k.ShiftLeft || k.ShiftRight) || Math.hypot(j.x, j.y) > 0.92;
    this.send({ t: 'input', mx: fx * fwd + rx * strafe, mz: fz * fwd + rz * strafe, sprint, fire: this.firing, yaw: +yaw.toFixed(4), pitch: +pitch.toFixed(4), jump: this.jumpQueued, seq: ++this.seq });
    this.jumpQueued = false;
  }

  // ------------------------------------------------------------------ server snapshot
  onState(msg, now) {
    if (!this.active || this.over) return;
    this.zone = msg.zone; this.alive = msg.alive;
    const seen = new Set(); let meSeen = false;
    for (const row of msg.players) {
      const [id, x, z, y, yaw, hp, veh, , ammo, reloading] = row;
      const e = this.entities.get(id); if (!e) continue;
      e.moving = e.init && Math.hypot(x - e.tx, z - e.tz) > 0.025;
      e.tx = x; e.ty = y; e.tz = z; e.tyaw = yaw; e.hp = hp; e.alive = true; e.veh = false;
      seen.add(id);
      if (id === this.you) {
        meSeen = true;
        this.local.x = x; this.local.z = z; this.local.y = y; this.local.hp = hp; this.local.alive = true;
        this.local.ammo = ammo ?? 30; this.local.reloading = !!reloading;
        if (this.first) { this.view.yaw = Math.atan2(x, z); this.view.pitch = 0.055; this.first = false; }
      }
    }
    for (const vrow of msg.vehicles) {
      const [id, x, z, yaw, driver] = vrow; const v = this.vehicles.get(id); if (!v) continue;
      v.tx = x; v.tz = z; v.tyaw = yaw; v.driver = driver;
      if (driver === this.you) { this.local.vehId = id; this.entities.get(this.you).veh = true; }
    }
    if (meSeen) {
      if (this.local.vehId) { const v = this.vehicles.get(this.local.vehId); if (!v || v.driver !== this.you) this.local.vehId = null; }
      if (!this.local.vehId) this.entities.get(this.you).veh = false;
    } else if (!this.first) { this.local.alive = false; }
    for (const e of this.entities.values()) if (!seen.has(e.id)) { e.alive = false; e.veh = false; }
    if (msg.shots?.length) this._handleShots(msg.shots, now);
    if (msg.feed?.length) this._handleFeed(msg.feed, now);
    this._setText('alive', String(msg.alive));
  }

  _handleShots(shots, now) {
    for (const s of shots) {
      const mine = s.s === this.you, onMe = s.t === this.you && s.hit;
      if (mine) {
        this.fsys.kick();
        const pos = this.fsys.muzzleWorld(this.muzzleVec);
        let fl = this.flashes.find((f) => f.expire < now) || this.flashes[0];
        fl.sp.position.copy(pos); fl.sp.visible = true; fl.sp.material.opacity = 1; fl.expire = now + 75;
      }
      if (onMe) { this.hurtUntil = now + 240; this.shake = Math.min(0.42, this.shake + 0.17); this.view.pitch = clamp(this.view.pitch + 0.012, -0.52, 0.62); }
      if (mine && s.hit) {
        this.hitUntil = now + (s.kill ? 280 : 130);
        this.el.hit.classList.add('show'); this.el.hit.classList.toggle('kill', !!s.kill);
        if (s.kill) {
          this.kills++; this.el.kills.textContent = String(this.kills);
          const victim = this.meta.get(s.t)?.name || 'FIGHTER';
          this.el.bannerName.textContent = this.t('eliminated', { name: victim });
          this.el.bannerSub.textContent = this.t('elimSub', { n: this.kills });
          this.el.banner.classList.add('show'); this.bannerUntil = now + 1750; this.shake = Math.min(0.3, this.shake + 0.08);
        }
      }
      if (s.hit && s.kill && s.t === this.you) { this.hurtUntil = now + 400; }
      // tracer line
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(s.x1, s.y1, s.z1), new THREE.Vector3(s.x2, s.y2, s.z2)]);
      const mat = tracerMat(); mat.color.set(mine ? '#e8ff8a' : onMe ? '#ff8a66' : '#ffd28a');
      const line = new THREE.Line(geo, mat); line.frustumCulled = false; this.fxGroup.add(line);
      this.tracers.push({ line, expire: now + 115 });
      if (this.tracers.length > 28) { const old = this.tracers.shift(); this.fxGroup.remove(old.line); old.line.geometry.dispose(); old.line.material.dispose(); }
    }
  }

  _handleFeed(feed, now) {
    for (const f of feed) {
      const row = document.createElement('div'); row.className = 'feedrow' + (f.iv ? ' human' : ''); row.dataset.expire = String(now + 6500);
      const kb = document.createElement('b'); kb.textContent = f.k;
      if (f.w === 'zone' || f.w === 'emote' || f.w === 'leave') { row.appendChild(kb); row.appendChild(document.createTextNode(' ' + f.v)); }
      else { row.appendChild(kb); const ic = document.createElement('i'); ic.textContent = '▸'; row.appendChild(ic); const vb = document.createElement('b'); vb.textContent = f.v; row.appendChild(vb); }
      this.el.feed.prepend(row);
      while (this.el.feed.children.length > 5) this.el.feed.lastChild.remove();
    }
  }

  showToast(text, now) { this.el.gametoast.textContent = text; this.el.gametoast.classList.add('show'); this.toastUntil = now + 2200; }

  // ------------------------------------------------------------------ per-frame update
  update(dt, time, now) {
    if (!this.active) return;
    dt = Math.min(dt, 0.05);
    if (!this.over) { this.inputAcc += dt; if (this.inputAcc >= 0.05) { this.inputAcc = this.inputAcc % 0.05; this._sendInput(); } }
    const me = this.entities.get(this.you);
    // vehicles interpolate
    const kv = 1 - Math.exp(-dt * 16);
    for (const v of this.vehicles.values()) {
      v.rx += (v.tx - v.rx) * kv; v.rz += (v.tz - v.rz) * kv;
      let dy = v.tyaw - v.ryaw; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU; v.ryaw += dy * kv;
      v.mesh.position.set(v.rx, heightAt(v.rx, v.rz), v.rz); v.mesh.rotation.y = v.ryaw;
    }
    const driving = !!(this.local.vehId && this.vehicles.get(this.local.vehId));
    const meOk = me && me.alive;
    // fighters (local pose + instanced remote + enemy markers)
    if (meOk) {
      const air = (me.ry - heightAt(me.rx, me.rz)) > 0.16;
      const k = this.keys;
      const sprinting = !!(k.ShiftLeft || k.ShiftRight) || Math.hypot(this.joy.x, this.joy.y) > 0.92;
      this.fsys.update(dt, time, this.entities, this.view.yaw, driving, !air, sprinting);
    } else this.fsys.update(dt, time, this.entities, this.view.yaw, true, true, false);

    // camera
    const cam = this.stage.camera;
    if (meOk) {
      const yaw = this.view.yaw, pitch = this.view.pitch, cp = Math.cos(pitch), sp = Math.sin(pitch);
      const fx = -Math.sin(yaw) * cp, fy = sp, fz = -Math.cos(yaw) * cp;
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      let tx, ty, tz, dist, shoulder;
      if (driving) { const v = this.vehicles.get(this.local.vehId); tx = v.rx; tz = v.rz; ty = heightAt(v.rx, v.rz) + 2.35; dist = 9.9; shoulder = 0; }
      else { tx = me.rx; ty = me.ry + 2.15; tz = me.rz; dist = this.stage.isMobile ? 7.0 : 6.5; shoulder = 0.88; }
      const dx = tx - fx * dist + rx * shoulder, dy = ty - fy * dist + 0.3, dz = tz - fz * dist + rz * shoulder;
      const groundCam = heightAt(dx, dz) + 0.85;
      const desiredY = Math.max(dy, groundCam);
      if (!this.camInit || this.camReset) { this.cameraPos.set(dx, desiredY, dz); this.camInit = true; this.camReset = false; }
      else {
        const kc = 1 - Math.exp(-dt * 26);
        this.cameraPos.x += (dx - this.cameraPos.x) * kc; this.cameraPos.y += (desiredY - this.cameraPos.y) * kc; this.cameraPos.z += (dz - this.cameraPos.z) * kc;
      }
      this.shake = Math.max(0, this.shake - dt * 1.5);
      const sh = this.shake * this.shake * 0.55;
      cam.position.set(this.cameraPos.x + Math.sin(time * 53) * sh, this.cameraPos.y + Math.sin(time * 47 + 1) * sh, this.cameraPos.z + Math.cos(time * 59) * sh);
      cam.rotation.set(pitch + Math.sin(time * 61) * sh * 0.35, yaw + Math.cos(time * 43) * sh * 0.35, Math.sin(time * 37) * sh * 0.2, 'YXZ');
    }

    // effects timers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      if (now >= tr.expire) { this.fxGroup.remove(tr.line); tr.line.geometry.dispose(); tr.line.material.dispose(); this.tracers.splice(i, 1); }
      else tr.line.material.opacity = clamp((tr.expire - now) / 115, 0, 1) * 0.95;
    }
    for (const fl of this.flashes) {
      if (!fl.sp.visible) continue;
      if (now >= fl.expire) fl.sp.visible = false; else fl.sp.material.opacity = clamp((fl.expire - now) / 75, 0, 1);
    }
    if (this.hitUntil && now >= this.hitUntil) { this.el.hit.classList.remove('show'); this.hitUntil = 0; }
    if (this.hurtUntil && now >= this.hurtUntil) { this.hurtUntil = 0; }
    this.el.hurt.classList.toggle('show', now < this.hurtUntil);
    if (this.bannerUntil && now >= this.bannerUntil) { this.el.banner.classList.remove('show'); this.bannerUntil = 0; }
    if (this.toastUntil && now >= this.toastUntil) { this.el.gametoast.classList.remove('show'); this.toastUntil = 0; }
    if (now >= this.feedPrune) {
      this.feedPrune = now + 500;
      for (const row of [...this.el.feed.children]) if (Number(row.dataset.expire) < now) row.remove();
    }
    this._updateHud(now);
    if (now - this.lastMini > 66) { this.lastMini = now; this._drawMini(); }
  }

  _setText(key, val) { if (this.cache[key] !== val) { this.cache[key] = val; const el = this.el[key]; if (el) el.textContent = val; } }

  _updateHud(now, force = false) {
    const l = this.local, z = this.zone;
    // health
    const hp = clamp(Math.round(l.hp), 0, 100);
    if (force || hp !== this.lastHp) {
      this.lastHp = hp; this.el.hpbar.style.width = hp + '%'; this.el.hptext.textContent = `${hp} / 100`; this.el.hpwrap.classList.toggle('low', hp <= 30);
    }
    // ammo
    if (force || l.ammo !== this.lastAmmo) { this.lastAmmo = l.ammo; this.el.ammo.textContent = String(l.ammo); }
    if (force || l.reloading !== this.lastReload) { this.lastReload = l.reloading; this.el.reload.textContent = l.reloading ? this.t('reloading') : this.t('auto'); }
    // zone
    let main, sub;
    if (z.phase === 'shrink') { main = `${this.t('zoneClosing')} · ${mmss(z.rem)}`; sub = `${this.t('zoneWord')} ${z.stage} · ${this.t('closingNow')}`; }
    else if (z.phase === 'final') { main = this.t('finalZone'); sub = `${this.t('zoneWord')} ${z.stage}`; }
    else { main = `${this.t('safeZone')} ${z.stage} · ${mmss(z.rem)}`; sub = `${this.t('zoneWord')} ${z.stage} · ${this.t('shrinkSoon')}`; }
    this._setText('zonetime', main); this._setText('zoneinfo', sub);
    const alive = l.alive;
    const outside = alive && Math.hypot(l.x, l.z) > z.r + 0.4;
    this.el.zonebox.classList.toggle('shrink', z.phase === 'shrink');
    this.el.zonebox.classList.toggle('danger', outside);
    this.el.zonealert.classList.toggle('show', outside);
    this.el.zonevignette.classList.toggle('show', outside);
    if (outside) this._setText('zonealert', this.t('outside'));
    // vehicle prompt
    const driving = !!l.vehId;
    let prompt = '', pname = '';
    if (driving) prompt = this.t('exitVehicle');
    else if (alive) {
      let best = null, bd = 4.8;
      for (const v of this.vehicles.values()) { if (v.driver !== -1) continue; const d = Math.hypot(v.rx - l.x, v.rz - l.z); if (d < bd) { bd = d; best = v; } }
      if (best) { prompt = this.t('enterVehicle', { name: best.name || 'Delta Jeep' }); pname = best.name || ''; }
    }
    const key = prompt + '|' + (driving ? 'd' : 'f');
    if (force || key !== this.lastPrompt) {
      this.lastPrompt = key; this.el.vehprompt.classList.toggle('show', !!prompt); if (prompt) this.el.vehtext.textContent = prompt;
    }
    const hint = driving ? this.t('vehicleHint') : this.t('onFootHint');
    if (force || hint !== this.lastHint) { this.lastHint = hint; this.el.hint.textContent = hint; }
    if (this.el.mapname.textContent !== this.t('mapName')) this.el.mapname.textContent = this.t('mapName');
  }

  // ------------------------------------------------------------------ minimap
  _buildMiniStatic() {
    const c = document.createElement('canvas'); c.width = 180; c.height = 180; const x = c.getContext('2d');
    const S = 180 / 264, px = (v) => 90 + v * S, py = (v) => 90 + v * S;
    x.fillStyle = '#426445'; x.fillRect(0, 0, 180, 180);
    // regional ground
    x.fillStyle = '#4d6241'; x.beginPath(); x.arc(px(-77), py(70), 42 * S, 0, TAU); x.fill();
    x.fillStyle = '#907b5c'; x.beginPath(); x.ellipse(px(-67), py(-55), 35 * S, 29 * S, 0, 0, TAU); x.fill();
    x.fillStyle = '#5a7f4b'; x.beginPath(); x.ellipse(px(70), py(-66), 40 * S, 33 * S, 0, 0, TAU); x.fill();
    // sea + sand
    x.fillStyle = '#d5c08c'; x.beginPath(); x.ellipse(px(80), py(86), 53 * S, 12.5 * S, 0, 0, TAU); x.fill();
    x.fillStyle = '#347f8c'; x.fillRect(px(10), py(92), 142 * S, 70);
    // hills
    for (const h of this.world.hills) { x.fillStyle = 'rgba(124,160,82,0.75)'; x.beginPath(); x.arc(px(h.x), py(h.z), h.r * S, 0, TAU); x.fill(); }
    // paddy fields
    for (const f of this.world.fields) { x.save(); x.translate(px(f.x), py(f.z)); x.rotate(f.rot); x.fillStyle = ['#86a852', '#c0aa4e', '#5e9b70', '#9bb25c'][f.c % 4]; x.fillRect(-f.w * S / 2, -f.d * S / 2, f.w * S, f.d * S); x.restore(); }
    // roads
    x.lineCap = 'round'; x.lineJoin = 'round';
    for (const r of this.world.roads) { x.beginPath(); r.samples.forEach(([sx, sz], i) => i ? x.lineTo(px(sx), py(sz)) : x.moveTo(px(sx), py(sz))); x.strokeStyle = '#9f9073'; x.lineWidth = Math.max(1.2, r.w * 2 * S * 0.85); x.stroke(); }
    // rivers
    for (const r of this.world.rivers) { x.beginPath(); r.samples.forEach(([sx, sz], i) => i ? x.lineTo(px(sx), py(sz)) : x.moveTo(px(sx), py(sz))); x.strokeStyle = '#3d8997'; x.lineWidth = Math.max(2, r.width * 2 * S); x.stroke(); }
    // bridges
    for (const b of this.world.bridges) { x.save(); x.translate(px(b.x), py(b.z)); x.rotate(-b.angle); x.fillStyle = '#e3d4b0'; x.fillRect(-1.4, -b.len * S / 2, 2.8, b.len * S); x.restore(); }
    // buildings
    for (const b of this.world.buildings) { const w = Math.max(1.6, b.w * S), d = Math.max(1.6, b.d * S); x.fillStyle = b.roof; x.globalAlpha = 0.92; x.fillRect(px(b.x) - w / 2, py(b.z) - d / 2, w, d); }
    x.globalAlpha = 1;
    // landmark labels
    x.font = '700 6.5px "DM Sans", Arial, sans-serif'; x.textAlign = 'center'; x.fillStyle = '#f4f1e2'; x.shadowColor = 'rgba(0,0,0,0.8)'; x.shadowBlur = 3;
    const lab = { dhaka: 'DHAKA', sylhet: 'SYLHET', sundarbans: 'SUNDARBANS', coxs: "COX'S", padma: 'PADMA' };
    for (const l of this.world.landmarks) x.fillText(lab[l.key] || l.label, px(l.x), py(l.z) - 2);
    x.shadowBlur = 0;
    this.miniStatic = c; this.miniS = S;
  }

  _drawMini() {
    const x = this.mctx, S = this.miniS, px = (v) => 90 + v * S, py = (v) => 90 + v * S, l = this.local, z = this.zone;
    x.clearRect(0, 0, 180, 180); x.drawImage(this.miniStatic, 0, 0);
    const zr = Math.max(0, z.r * S);
    // storm outside the safe circle
    x.save(); x.beginPath(); x.rect(0, 0, 180, 180); x.arc(px(0), py(0), zr, 0, TAU, true); x.fillStyle = 'rgba(10,17,12,0.52)'; x.fill('evenodd'); x.restore();
    x.strokeStyle = '#d8ff3e'; x.lineWidth = 1.6; x.beginPath(); x.arc(px(0), py(0), Math.max(0.2, zr), 0, TAU); x.stroke();
    if (z.nextR > 0.3) { x.setLineDash([4, 3]); x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 1; x.beginPath(); x.arc(px(0), py(0), z.nextR * S, 0, TAU); x.stroke(); x.setLineDash([]); }
    // vehicles
    for (const v of this.vehicles.values()) { x.fillStyle = v.driver === -1 ? '#ffd166' : '#ff9a52'; x.fillRect(px(v.rx) - 2, py(v.rz) - 2, 4, 4); }
    // nearby fighters
    for (const e of this.entities.values()) {
      if (!e.alive || e.id === this.you || !e.init) continue;
      const d = Math.hypot(e.rx - l.x, e.rz - l.z); if (d > 58) continue;
      x.fillStyle = e.veh ? '#ffb24a' : '#ff6a52'; x.beginPath(); x.arc(px(e.rx), py(e.rz), e.veh ? 2.6 : 2.1, 0, TAU); x.fill();
    }
    // player arrow
    x.save(); x.translate(px(l.x), py(l.z)); x.rotate(-this.view.yaw);
    x.fillStyle = '#e8ff8a'; x.strokeStyle = '#132014'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, -6); x.lineTo(4.4, 5); x.lineTo(0, 2.6); x.lineTo(-4.4, 5); x.closePath(); x.fill(); x.stroke(); x.restore();
  }

  onMatchEnd() { this.over = true; this.firing = false; this.dragLook = false; this.jumpQueued = false; if (document.pointerLockElement === this.canvas) document.exitPointerLock?.(); }

  dispose() {
    this.active = false; this.over = true;
    for (const [target, type, fn, opts] of this._bound) target.removeEventListener(type, fn, opts);
    this._bound = [];
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    for (const tr of this.tracers) { this.fxGroup.remove(tr.line); tr.line.geometry.dispose(); tr.line.material.dispose(); }
    for (const fl of this.flashes) fl.sp.material.dispose();
    this.stage.scene.remove(this.vehGroup); this.stage.scene.remove(this.fxGroup); this.fsys.dispose();
    this.el.feed.innerHTML = ''; this.el.knob.style.transform = '';
  }
}
