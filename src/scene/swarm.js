// The welcome swarm: a few hundred small butterflies, drawn in a single instanced
// draw call. The sequence:
//   1. a soft orb of light gathers in the middle of the screen,
//   2. it bursts and the butterflies spiral out of it in a 3D vortex, leaving golden dust,
//   3. they fly in from the vortex and settle into the Dream Events logo, which turns
//      gently in 3D (following the pointer) while a shimmer of light runs across it,
//   4. on release they burst out and fly past the camera; a few stay on as an ambient
//      flutter around the hero.
import * as THREE from "three";
import { wingShape } from "./butterfly.js";

const SWARM_VERTEX = /* glsl */ `
  attribute float aSide;      // +1 right wing, -1 left wing, 0 body
  attribute vec3 aColor;
  attribute vec3 aMotion;     // x: flap phase, y: flap speed, z: flap amount
  attribute vec2 aAlpha;      // x: opacity, y: glow while flying
  uniform float uTime;
  uniform float uSweep;       // world x of the shimmer across the logo
  uniform float uSweepW;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSide;
  varying float vShade;
  varying float vIri;
  varying float vGlint;
  varying float vGlow;
  void main() {
    vec3 p = position;
    vUv = abs(p.xy);
    float a = 0.0;
    if (aSide != 0.0) {
      float f = sin(uTime * aMotion.y + aMotion.x) * 0.5 + 0.5;
      f = f * f * (3.0 - 2.0 * f);
      a = (-0.15 + f * 1.25) * aMotion.z;
      float x = abs(p.x);
      p.x = sign(p.x) * x * cos(a);
      p.z = x * sin(a);
      vShade = 0.8 + 0.2 * cos(a);
    } else {
      vShade = 1.0;
    }
    vIri = a;
    vSide = aSide;
    vColor = aColor;
    vAlpha = aAlpha.x;
    vGlow = aAlpha.y;
    float ix = instanceMatrix[3][0];
    float d = (ix - uSweep) / uSweepW;
    vGlint = exp(-d * d);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  }
`;

const SWARM_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSide;
  varying float vShade;
  varying float vIri;
  varying float vGlint;
  varying float vGlow;
  void main() {
    if (vSide == 0.0) {
      gl_FragColor = vec4(0.09, 0.2, 0.29, vAlpha * uOpacity);
      return;
    }
    vec2 p = vUv;
    float r = length(p);
    bool fore = p.y > 0.02;
    // root glow -> brand colour -> deeper edge
    vec3 base = mix(vec3(dot(vColor, vec3(0.333))), vColor, 1.35);
    base = base * 1.12 + vec3(0.07, 0.12, 0.15);
    base = mix(base, base * 1.12 + vec3(0.05, 0.08, 0.1), vGlow);
    vec3 col = mix(base * 1.25 + 0.12, base, smoothstep(0.05, 0.62, r));
    // thin-film shimmer: the hue drifts with the wing angle (teal -> sky -> lilac)
    float k = vIri * 0.55 + r * 0.6;
    vec3 iri = vec3(0.55, 0.78, 0.86) + vec3(0.22, 0.12, 0.1) * cos(6.2831 * (vec3(0.0, 0.18, 0.36) + k));
    col = mix(col, iri, 0.3 + 0.15 * vGlow);
    // veins and a deeper rim
    float rim = fore ? smoothstep(0.9, 1.2, r) : smoothstep(0.62, 0.98, r);
    col = mix(col, base * 0.66, rim * 0.55);
    float vein = smoothstep(0.035, 0.0, abs(fract(atan(p.y, p.x) * 2.4) - 0.5) - 0.46) * smoothstep(0.15, 0.5, r) * (1.0 - rim);
    col = mix(col, base * 0.8, vein * 0.25);
    // a pearl spot near each wing tip, gold on the forewing
    float s = 1.0 - smoothstep(0.03, 0.065, distance(p, fore ? vec2(1.0, 0.74) : vec2(0.78, -0.6)));
    col = mix(col, fore ? vec3(1.0, 0.9, 0.62) : vec3(1.0), s * 0.9);
    col *= vShade;
    // the shimmer sweeping across the logo
    col = mix(col, vec3(1.0, 0.95, 0.8), vGlint * 0.62);
    gl_FragColor = vec4(min(col, vec3(1.0)), vAlpha * uOpacity);
  }
`;

// Golden dust left behind by the butterflies. A ring buffer of particles whose motion is
// worked out on the GPU from their birth time, so only new particles are written each frame.
const DUST_VERTEX = /* glsl */ `
  attribute vec4 aBirth;   // xyz: start position, w: birth time
  attribute vec4 aVel;     // xyz: velocity, w: life (s)
  attribute vec2 aLook;    // x: size, y: colour pick
  uniform float uTime;
  uniform float uPixel;
  varying float vA;
  varying vec3 vCol;
  void main() {
    float age = uTime - aBirth.w;
    float life = aVel.w;
    float k = clamp(age / life, 0.0, 1.0);
    vec3 p = aBirth.xyz + aVel.xyz * age * (1.0 - 0.35 * k) + vec3(0.0, -0.18, 0.0) * age * age;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    bool live = age >= 0.0 && age < life;
    vA = live ? sin(k * 3.14159) * (0.6 + 0.4 * sin(age * 18.0 + aLook.y * 40.0)) : 0.0;
    gl_PointSize = live ? aLook.x * uPixel * (1.0 - 0.4 * k) * (150.0 / -mv.z) : 0.0;
    vCol = aLook.y < 0.6 ? vec3(0.88, 0.62, 0.22) : aLook.y < 0.85 ? vec3(0.2, 0.66, 0.72) : vec3(0.45, 0.52, 0.9);
  }
`;
const DUST_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying float vA;
  varying vec3 vCol;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float core = exp(-dot(q, q) * 9.0);
    float rays = exp(-abs(q.x) * 16.0) * exp(-abs(q.y) * 2.6) + exp(-abs(q.y) * 16.0) * exp(-abs(q.x) * 2.6);
    float a = clamp(core + rays * 0.7, 0.0, 1.0) * vA * uOpacity;
    if (a < 0.01) discard;
    gl_FragColor = vec4(mix(vCol, vec3(1.0, 0.98, 0.9), core * 0.5), a);
  }
`;

export class Dust {
  constructor(capacity = 1400, pixelRatio = 1) {
    this.cap = capacity;
    this.next = 0;
    const g = new THREE.BufferGeometry();
    this.birth = new THREE.BufferAttribute(new Float32Array(capacity * 4).fill(-99), 4);
    this.vel = new THREE.BufferAttribute(new Float32Array(capacity * 4).fill(0.001), 4);
    this.look = new THREE.BufferAttribute(new Float32Array(capacity * 2), 2);
    [this.birth, this.vel, this.look].forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(capacity * 3), 3));
    g.setAttribute("aBirth", this.birth);
    g.setAttribute("aVel", this.vel);
    g.setAttribute("aLook", this.look);
    this.material = new THREE.ShaderMaterial({
      vertexShader: DUST_VERTEX,
      fragmentShader: DUST_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uPixel: { value: pixelRatio }, uOpacity: { value: 1 } },
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.dirty = false;
  }
  emit(p, t, spread = 0.25, drift = 0.35, life = 1.3, size = 1) {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    const R = Math.random;
    this.birth.setXYZW(i, p.x + (R() - 0.5) * spread, p.y + (R() - 0.5) * spread, p.z + (R() - 0.5) * spread, t);
    this.vel.setXYZW(i, (R() - 0.5) * drift, (R() - 0.3) * drift, (R() - 0.5) * drift, life * (0.6 + R() * 0.8));
    this.look.setXY(i, (0.6 + R() * 1.1) * size, R());
    this.dirty = true;
  }
  update(t) {
    this.material.uniforms.uTime.value = t;
    if (this.dirty) {
      this.birth.needsUpdate = this.vel.needsUpdate = this.look.needsUpdate = true;
      this.dirty = false;
    }
  }
}

// The orb of light the swarm is born from: a soft radial sprite.
function orbTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.16, "rgba(255,250,232,0.98)");
  grd.addColorStop(0.34, "rgba(246,214,148,0.55)");
  grd.addColorStop(0.58, "rgba(143,214,226,0.22)");
  grd.addColorStop(1, "rgba(143,214,226,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildGeometry() {
  const wing = new THREE.ShapeGeometry(wingShape(), 6);
  const wp = wing.getAttribute("position");
  const idx = wing.getIndex();
  const pos = [];
  const side = [];
  const index = [];
  let base = 0;
  for (const s of [1, -1]) {
    for (let i = 0; i < wp.count; i++) {
      pos.push(wp.getX(i) * s, wp.getY(i), 0);
      side.push(s);
    }
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i) + base;
      const b = idx.getX(i + 1) + base;
      const c = idx.getX(i + 2) + base;
      index.push(...(s > 0 ? [a, b, c] : [a, c, b]));
    }
    base += wp.count;
  }
  // slim body
  const bw = 0.055;
  pos.push(-bw, -0.42, 0.01, bw, -0.42, 0.01, bw, 0.36, 0.01, -bw, 0.36, 0.01);
  side.push(0, 0, 0, 0);
  index.push(base, base + 1, base + 2, base, base + 2, base + 3);

  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 1));
  g.setIndex(index);
  wing.dispose();
  return g;
}

// Sample points (and colours) from the logo image, evenly spread.
async function sampleLogo(src, count) {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  await img.decode();
  const W = 220;
  const H = Math.round((W * img.naturalHeight) / img.naturalWidth);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;
  const solid = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (data[i + 3] > 150) solid.push([x, y, data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]);
    }
  // dart throwing with a shrinking radius until we have enough points
  const area = solid.length;
  let r = Math.sqrt(area / count) * 0.92;
  let picked = [];
  let rnd = 12345;
  const rand = () => ((rnd = (rnd * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let attempt = 0; attempt < 6 && picked.length < count; attempt++) {
    picked = [];
    const cell = r / Math.SQRT2;
    const gw = Math.ceil(W / cell);
    const grid = new Map();
    const order = solid.map((_, i) => i).sort(() => rand() - 0.5);
    for (const i of order) {
      const [x, y] = solid[i];
      const gx = Math.floor(x / cell);
      const gy = Math.floor(y / cell);
      let ok = true;
      for (let dy = -2; dy <= 2 && ok; dy++)
        for (let dx = -2; dx <= 2 && ok; dx++) {
          const q = grid.get((gy + dy) * gw + gx + dx);
          if (q && (q[0] - x) ** 2 + (q[1] - y) ** 2 < r * r) ok = false;
        }
      if (!ok) continue;
      grid.set(gy * gw + gx, solid[i]);
      picked.push(solid[i]);
      if (picked.length >= count) break;
    }
    r *= 0.88;
  }
  return picked.slice(0, count).map(([x, y, cr, cg, cb]) => ({ x: x / W - 0.5, y: 0.5 - y / H, aspect: W / H, color: [cr, cg, cb] }));
}

const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// Timeline of the welcome, in seconds from the moment the swarm is laid out.
const ORB_GROW = 1.05; // the light gathers
const BURST = 1.05; // ...and bursts
const EMERGE_SPREAD = 0.6;

export class Swarm {
  constructor({ count = 260, ambient = 26, quick = false, seed = 3, pixelRatio = 1, dust = 1600 } = {}) {
    this.count = count;
    this.ambient = Math.min(ambient, count);
    this.quick = quick;
    this.ready = false;
    this.formed = false;
    this.burst = false;
    this.formedAt = Infinity;
    this.released = quick;
    this.releaseT = quick ? -10 : Infinity;
    this.opacity = 1;
    let s = seed >>> 0;
    this.rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

    this.geometry = buildGeometry();
    this.colors = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    this.motion = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
    this.motion.setUsage(THREE.DynamicDrawUsage);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("aColor", this.colors);
    this.geometry.setAttribute("aMotion", this.motion);
    this.geometry.setAttribute("aAlpha", this.alpha);
    this.material = new THREE.ShaderMaterial({
      vertexShader: SWARM_VERTEX,
      fragmentShader: SWARM_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 }, uSweep: { value: 1e4 }, uSweepW: { value: 1 } },
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;

    this.dust = new Dust(quick ? 400 : dust, pixelRatio);
    this.dustRate = count > 200 ? 3.2 : 4;
    this.orb = new THREE.Sprite(new THREE.SpriteMaterial({ map: orbTexture(), transparent: true, depthWrite: false, opacity: 0 }));
    this.orb.visible = false;
    this.objects = [this.dust.points, this.mesh, this.orb];

    this.b = [];
    for (let i = 0; i < count; i++) {
      this.b.push({
        pos: new THREE.Vector3(),
        prev: new THREE.Vector3(),
        target: new THREE.Vector3(),
        start: new THREE.Vector3(),
        c1: new THREE.Vector3(),
        c2: new THREE.Vector3(),
        end: new THREE.Vector3(),
        push: new THREE.Vector3(),
        // vortex
        emerge: 0,
        vdur: 1,
        th0: 0,
        spin: 0,
        R: 1,
        zb: 0,
        za: 0,
        lift: 0,
        // flight into the logo
        fdur: 1,
        delay: 0,
        dur: 1,
        roll: (this.rand() - 0.5) * 0.7,
        phase: this.rand() * 6.28,
        speed: 9 + this.rand() * 5,
        a: 0,
        glow: 1,
        fly: false,
        // wandering after release
        home: new THREE.Vector3(),
        wf: new THREE.Vector3(0.1 + this.rand() * 0.25, 0.12 + this.rand() * 0.3, 0.08 + this.rand() * 0.2),
        wa: new THREE.Vector3(1.2 + this.rand() * 2.5, 0.6 + this.rand() * 1.2, 0.8 + this.rand() * 1.8),
        wp: new THREE.Vector3(this.rand() * 6.28, this.rand() * 6.28, this.rand() * 6.28),
        keep: i < this.ambient,
      });
    }
    this.dummy = new THREE.Object3D();
    this.q = new THREE.Quaternion();
    this.formQ = new THREE.Quaternion();
    this.formE = new THREE.Euler();
    this.m = new THREE.Matrix4();
    this.v1 = new THREE.Vector3();
    this.v2 = new THREE.Vector3();
    this.v3 = new THREE.Vector3();
    this.v4 = new THREE.Vector3();
    this.cam = new THREE.Vector3(0, 0, 19);
    this.yaw = 0;
    this.pitch = 0;
    this.layoutInfo = null;
  }

  async init(logoSrc) {
    try {
      this.points = await sampleLogo(logoSrc, this.count);
    } catch (err) {
      console.warn("swarm: logo sampling failed", err);
      this.points = Array.from({ length: this.count }, () => ({ x: (this.rand() - 0.5) * 0.9, y: (this.rand() - 0.5) * 0.5, aspect: 1.74, color: [0.25, 0.55, 0.62] }));
    }
    this.count = Math.min(this.count, this.points.length);
    this.mesh.count = this.count;
    this.points.forEach((p, i) => this.colors.setXYZ(i, ...p.color));
    this.colors.needsUpdate = true;
    this.ready = true;
    this.mesh.visible = true;
    return this;
  }

  /** Place the formation: centre (world), width (world units), camera for flight paths. */
  layout(center, width, camera) {
    const D = camera.position.z - center.z;
    const hh = D * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    this.layoutInfo = { center: center.clone(), width, hw: hh * camera.aspect, hh };
    if (!this.points) return;
    const spacing = (width / Math.sqrt(this.count * 1.25)) * 0.9;
    this.size = Math.max(0.05, spacing * 0.62);
    const aspect = this.points[0].aspect;
    this.points.forEach((p, i) => {
      const b = this.b[i];
      b.target.set(p.x * width, (p.y * width) / aspect, (this.rand() - 0.5) * width * 0.09);
    });
    this.orb.position.copy(center);
    if (!this.started) this.prepareFlights(camera);
  }

  /** Where butterfly b is in its vortex at progress x (0..1), relative to the centre. */
  vortexAt(b, x, out) {
    const e = easeOutCubic(x);
    const th = b.th0 + b.spin * x;
    const rad = b.R * e;
    return out.set(Math.cos(th) * rad, Math.sin(th) * rad * 0.6 + b.lift * e, b.zb * e + Math.sin(th * 1.3 + b.phase) * b.za * e);
  }

  prepareFlights(camera) {
    this.started = true;
    const r = this.rand;
    const { hw, width } = this.layoutInfo;
    this.b.forEach((b, i) => {
      if (i >= this.count) return;
      b.emerge = BURST + Math.pow(r(), 1.6) * EMERGE_SPREAD;
      b.vdur = 1.15 + r() * 0.5;
      b.th0 = r() * Math.PI * 2;
      b.spin = Math.PI * 2 * (0.75 + r() * 0.5);
      b.R = Math.min(hw * (0.3 + r() * 0.62), width * 1.5 + r() * width * 0.4);
      b.zb = (r() - 0.25) * 6;
      b.za = 0.6 + r() * 1.8;
      b.lift = (r() - 0.3) * 1.6;
      b.fdur = 1.3 + r() * 0.55;
      // vortex end point and the tangent it leaves on
      this.vortexAt(b, 1, b.start);
      this.vortexAt(b, 0.96, this.v1);
      const tan = this.v2.copy(b.start).sub(this.v1).normalize();
      b.c1.copy(b.start).addScaledVector(tan, 2 + r() * 1.6);
      b.c2.set((r() - 0.5) * 2.4, 0.5 + r() * 1.5, 1.4 + r() * 2.2);
      b.pos.copy(this.layoutInfo.center);
      b.prev.copy(b.pos);
    });
    if (this.quick) this.scatter(0, true);
  }

  /** Send the butterflies out from the logo (or straight to their wander spots when quick). */
  scatter(t, instant = false) {
    this.released = true;
    this.releaseT = t;
    const r = this.rand;
    const c = this.layoutInfo?.center || new THREE.Vector3();
    const cam = this.cam;
    this.b.forEach((b, i) => {
      if (i >= this.count) return;
      const dir = this.v1.copy(b.pos).sub(c);
      dir.z = 0;
      if (dir.lengthSq() < 1e-4) dir.set(r() - 0.5, r() - 0.5, 0);
      dir.normalize();
      b.start.copy(b.pos);
      b.delay = r() * 0.4 + (b.keep ? 0.1 : 0);
      if (b.keep || instant) {
        b.home.set(1.5 + r() * 11, (r() - 0.45) * 8, -3 - r() * 9);
        if (!b.keep) b.home.set(c.x + (r() - 0.5) * 22, c.y + (r() - 0.35) * 11, c.z - 2 - r() * 12);
        b.c1.copy(b.pos).addScaledVector(dir, 2.5 + r() * 3).add(this.v2.set(0, 1 + r() * 2, 1 + r() * 2.5));
        b.c2.copy(b.home).add(this.v2.set((r() - 0.5) * 4, 2 + r() * 2, 2));
        b.end.copy(b.home);
        b.dur = 2.2 + r() * 1.6;
        b.past = false;
      } else {
        // burst outwards, then sweep past the camera
        const ang = Math.atan2(dir.y, dir.x) + (r() - 0.5) * 0.9;
        const rr = 2.5 + r() * 4.5;
        b.c1.copy(b.pos).addScaledVector(dir, 1.4 + r() * 2.2).add(this.v2.set(0, 0.4 + r(), 1.5 + r() * 2));
        b.c2.set(cam.x + Math.cos(ang) * rr * 0.9, cam.y + Math.sin(ang) * rr * 0.6, cam.z - 4 - r() * 3);
        b.end.set(cam.x + Math.cos(ang) * rr * 1.6, cam.y + Math.sin(ang) * rr, cam.z + 3 + r() * 3);
        b.dur = 1.5 + r() * 0.9;
        b.past = true;
      }
      if (instant) {
        b.pos.copy(b.home);
        b.prev.copy(b.home);
        b.delay = -99;
        b.a = b.keep ? 1 : 0;
      }
    });
  }

  update(t, dt, camera, pointer) {
    if (!this.ready || !this.layoutInfo) return;
    const { center, width } = this.layoutInfo;
    const camQ = camera.quaternion;
    const camPos = camera.position;
    if (!this.released) this.cam.copy(camPos);
    const R = Math.random;
    let arrived = 0;
    let visible = 0;

    // the logo turns gently in 3D, leaning towards the pointer
    const nx = pointer?.nx || 0;
    const ny = pointer?.ny || 0;
    this.yaw += (nx * 0.32 + Math.sin(t * 0.55) * 0.12 - this.yaw) * (1 - Math.exp(-dt * 3));
    this.pitch += (-ny * 0.18 + Math.sin(t * 0.41) * 0.05 - this.pitch) * (1 - Math.exp(-dt * 3));
    this.formE.set(this.pitch, this.yaw, 0);
    this.formQ.setFromEuler(this.formE);

    // ----- the orb of light -----
    if (!this.quick && !this.released && t < BURST + 0.9) {
      const grow = easeOutCubic(clamp(t / ORB_GROW));
      const pop = clamp((t - BURST) / 0.8);
      const sz = width * (0.12 + 0.2 * grow + 0.9 * easeOutCubic(pop)) * (1 + Math.sin(t * 11) * 0.04 * (1 - pop));
      this.orb.scale.set(sz, sz, 1);
      this.orb.material.opacity = Math.min(grow * 1.2, 1) * (1 - pop) * this.opacity;
      this.orb.visible = true;
      // dust drawn into the orb before the burst
      if (t < BURST) for (let k = 0; k < 3; k++) {
        const a = R() * 6.283;
        const d = width * (0.5 + R() * 0.5);
        this.v1.set(center.x + Math.cos(a) * d, center.y + Math.sin(a) * d * 0.7, center.z + (R() - 0.5));
        this.dust.emit(this.v1, t, 0.1, 0, 0.9, 0.9);
        const j = (this.dust.next + this.dust.cap - 1) % this.dust.cap;
        this.dust.vel.setXYZW(j, (center.x - this.v1.x) * 1.1, (center.y - this.v1.y) * 1.1, 0, 0.8);
      }
    } else this.orb.visible = false;
    if (!this.burst && !this.quick && t >= BURST) {
      this.burst = true;
      for (let k = 0; k < 160; k++) this.dust.emit(center, t, 0.3, 4.5, 1.6, 1.2);
      window.dispatchEvent(new CustomEvent("de:swarm-burst"));
    }

    for (let i = 0; i < this.count; i++) {
      const b = this.b[i];
      b.prev.copy(b.pos);
      let settle = 0; // 1 = sitting in the logo, facing us
      let flapAmt = 1;
      let flapSpeed = 1;
      let scale = 1;
      b.fly = false;

      // the logo position, turned with the formation
      const tgt = this.v4.copy(b.target).applyQuaternion(this.formQ).add(center);

      if (!this.released) {
        const tv = t - b.emerge;
        if (tv < 0) {
          b.pos.copy(center);
          b.a = 0;
        } else if (tv < b.vdur) {
          const x = tv / b.vdur;
          this.vortexAt(b, x, b.pos).add(center);
          b.a = Math.min(1, b.a + dt * 5);
          scale = 0.25 + 0.75 * easeOutCubic(clamp(x * 2.2));
          flapSpeed = 1.25;
          b.fly = true;
        } else {
          const x = clamp((tv - b.vdur) / b.fdur);
          const e = 1 - Math.pow(1 - x, 2.3);
          bezier(b.pos, this.v1.copy(b.start).add(center), this.v2.copy(b.c1).add(center), this.v3.copy(b.c2).add(tgt), tgt, e);
          b.a = 1;
          b.fly = x < 0.92;
          if (x >= 1) {
            arrived++;
            // breathe in place
            b.pos.x += Math.sin(t * 0.9 + b.phase) * 0.018;
            b.pos.y += Math.sin(t * 1.3 + b.phase * 1.7) * 0.022;
          }
          settle = clamp((x - 0.8) / 0.2);
          flapAmt = 1 - settle * 0.72;
          flapSpeed = 1 - settle * 0.55;
          // gentle repel from the pointer, then drift back
          if (pointer && pointer.active && x >= 1) {
            const dx = b.pos.x + b.push.x - pointer.world.x;
            const dy = b.pos.y + b.push.y - pointer.world.y;
            const d2 = dx * dx + dy * dy;
            const Rr = width * 0.11;
            if (d2 < Rr * Rr) {
              const d = Math.sqrt(d2) || 1;
              const k = (1 - d / Rr) * 0.9;
              b.push.x += (dx / d) * k * dt * 6;
              b.push.y += (dy / d) * k * dt * 6;
              b.push.z += k * dt * 3;
              if (R() < dt * 6) this.dust.emit(b.pos, t, 0.1, 0.5, 0.9, 0.8);
            }
          }
          b.push.multiplyScalar(Math.exp(-dt * 2.2));
          b.pos.add(b.push);
          settle *= 1 - clamp(b.push.length() * 3);
        }
        b.glow = 1 - settle;
      } else {
        const rt = t - this.releaseT;
        const x = clamp((rt - b.delay) / b.dur);
        if (x < 1 && b.delay > -50) {
          const e = b.past ? x * x * (2.2 - 1.2 * x) : easeInOut(x);
          bezier(b.pos, b.start, b.c1, b.c2, b.end, Math.max(e, 0));
          flapAmt = 1.15;
          flapSpeed = 1.2;
          b.fly = rt > b.delay;
          b.glow = Math.min(1, b.glow + dt * 2);
        } else if (b.keep || !b.past) {
          const w = b.wf;
          b.pos.set(
            b.home.x + Math.sin(t * w.x + b.wp.x) * b.wa.x,
            b.home.y + Math.sin(t * w.y + b.wp.y) * b.wa.y,
            b.home.z + Math.sin(t * w.z + b.wp.z) * b.wa.z
          );
          if (b.delay > -50 && !b.landed) b.landed = t;
          if (b.landed) {
            const k = clamp((t - b.landed) / 1.2);
            if (k < 1) b.pos.lerpVectors(b.home, b.pos, easeInOut(k));
          }
          b.glow = Math.max(0, b.glow - dt);
        }
        if (b.keep) b.a = Math.min(1, b.a + dt * 2);
        else if (b.past) {
          const dz = camPos.distanceTo(b.pos);
          b.a = Math.min(clamp((dz - 1.2) / 2.5), 1 - clamp((x - 0.75) / 0.25));
          if (x >= 1) b.a = 0;
        } else b.a = Math.max(0, 1 - clamp((rt - 1.2 - b.delay) / 1.6));
      }

      // golden dust behind anything in flight
      if (b.fly && b.a > 0.2 && R() < dt * this.dustRate) this.dust.emit(b.pos, t, this.size * 0.6, 0.3, 1.2, 1);
      else if (!this.released && settle > 0.9 && R() < dt * 0.12) this.dust.emit(b.pos, t, this.size * 0.4, 0.15, 1.1, 0.8);

      // orientation: facing the camera in the logo, following the flight path otherwise
      const vel = this.v1.copy(b.pos).sub(b.prev);
      const speed = vel.length();
      const fwd = speed > 1e-5 ? vel.multiplyScalar(1 / speed) : this.v1.set(0, 1, 0).applyQuaternion(camQ);
      const toCam = this.v2.copy(camPos).sub(b.pos).normalize();
      const nrm = this.v3.copy(toCam).addScaledVector(fwd, -fwd.dot(toCam));
      if (nrm.lengthSq() < 1e-6) nrm.set(0, 0, 1);
      nrm.normalize();
      const right = this.v2.copy(fwd).cross(nrm).normalize();
      this.m.makeBasis(right, fwd, nrm);
      this.q.setFromRotationMatrix(this.m);
      if (settle > 0) {
        this.dummy.quaternion.copy(this.formQ).multiply(camQ);
        this.dummy.rotateZ(b.roll);
        this.dummy.rotateX(-0.25);
        this.q.slerp(this.dummy.quaternion, settle);
      }
      this.dummy.position.copy(b.pos);
      this.dummy.quaternion.copy(this.q);
      const sc = this.size * scale * (0.55 + 0.45 * b.a);
      this.dummy.scale.setScalar(this.released && b.keep ? this.size * 1.25 : sc);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.motion.setXYZ(i, b.phase, b.speed * flapSpeed, flapAmt);
      this.alpha.setXY(i, b.a, b.glow);
      if (b.a > 0.01) visible++;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.motion.needsUpdate = true;
    this.alpha.needsUpdate = true;
    const u = this.material.uniforms;
    u.uTime.value = t;
    u.uOpacity.value = this.opacity;
    // a shimmer of light runs across the finished logo every few seconds
    if (this.formed && !this.released) {
      const k = ((t - this.formedAt - 0.1) % 2.6) / 1.1;
      u.uSweep.value = k <= 1 ? center.x + (k * 1.5 - 0.75) * width : 1e4;
      u.uSweepW.value = width * 0.1;
    } else u.uSweep.value = 1e4;
    this.dust.material.uniforms.uOpacity.value = this.opacity;
    this.dust.update(t);

    if (!this.released && !this.formed && arrived >= this.count * 0.97) {
      this.formed = true;
      this.formedAt = t;
      window.dispatchEvent(new CustomEvent("de:swarm-formed"));
    }
    // once the extras are gone, draw only the ambient ones
    if (this.released && visible <= this.ambient && t - this.releaseT > 4) this.mesh.count = this.ambient;
  }
}

function bezier(out, a, b, c, d, x) {
  const u = 1 - x;
  return out
    .set(0, 0, 0)
    .addScaledVector(a, u * u * u)
    .addScaledVector(b, 3 * u * u * x)
    .addScaledVector(c, 3 * u * x * x)
    .addScaledVector(d, x * x * x);
}
