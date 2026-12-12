// The welcome swarm: a few hundred small butterflies, drawn in a single instanced
// draw call, that fly in from all around and settle into the shape (and colours) of
// the Dream Events logo. When the welcome is released they burst out and stay on as a
// light ambient flutter around the hero.
import * as THREE from "three";
import { wingShape } from "./butterfly.js";

const SWARM_VERTEX = /* glsl */ `
  attribute float aSide;      // +1 right wing, -1 left wing, 0 body
  attribute vec3 aColor;
  attribute vec3 aMotion;     // x: flap phase, y: flap speed, z: flap amount
  attribute float aAlpha;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSide;
  varying float vShade;
  void main() {
    vec3 p = position;
    vUv = abs(p.xy);
    if (aSide != 0.0) {
      float f = sin(uTime * aMotion.y + aMotion.x) * 0.5 + 0.5;
      f = f * f * (3.0 - 2.0 * f);
      float a = (-0.15 + f * 1.25) * aMotion.z;
      float x = abs(p.x);
      p.x = sign(p.x) * x * cos(a);
      p.z = x * sin(a);
      vShade = 0.82 + 0.18 * cos(a);
    } else {
      vShade = 1.0;
    }
    vSide = aSide;
    vColor = aColor;
    vAlpha = aAlpha;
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
    vec3 col = mix(base * 1.22 + 0.1, base, smoothstep(0.05, 0.6, r));
    float rim = fore ? smoothstep(0.9, 1.2, r) : smoothstep(0.62, 0.98, r);
    col = mix(col, base * 0.72, rim * 0.5);
    // a pearl spot near each wing tip
    float s = 1.0 - smoothstep(0.03, 0.06, distance(p, fore ? vec2(1.0, 0.74) : vec2(0.78, -0.6)));
    col = mix(col, vec3(1.0), s * 0.85);
    col *= vShade;
    gl_FragColor = vec4(min(col, vec3(1.0)), vAlpha * uOpacity);
  }
`;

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
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export class Swarm {
  constructor({ count = 260, ambient = 26, quick = false, seed = 3 } = {}) {
    this.count = count;
    this.ambient = Math.min(ambient, count);
    this.quick = quick;
    this.ready = false;
    this.formed = false;
    this.released = quick;
    this.releaseT = quick ? -10 : Infinity;
    this.opacity = 1;
    let s = seed >>> 0;
    this.rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

    this.geometry = buildGeometry();
    this.colors = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    this.motion = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    this.motion.setUsage(THREE.DynamicDrawUsage);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("aColor", this.colors);
    this.geometry.setAttribute("aMotion", this.motion);
    this.geometry.setAttribute("aAlpha", this.alpha);
    this.material = new THREE.ShaderMaterial({
      vertexShader: SWARM_VERTEX,
      fragmentShader: SWARM_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;

    this.b = [];
    for (let i = 0; i < count; i++) {
      this.b.push({
        pos: new THREE.Vector3(),
        prev: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        target: new THREE.Vector3(),
        start: new THREE.Vector3(),
        c1: new THREE.Vector3(),
        c2: new THREE.Vector3(),
        push: new THREE.Vector3(),
        delay: 0,
        dur: 1,
        roll: (this.rand() - 0.5) * 0.7,
        phase: this.rand() * 6.28,
        speed: 9 + this.rand() * 5,
        flap: 1,
        a: 0,
        // wandering after release
        home: new THREE.Vector3(),
        wf: new THREE.Vector3(0.1 + this.rand() * 0.25, 0.12 + this.rand() * 0.3, 0.08 + this.rand() * 0.2),
        wa: new THREE.Vector3(1.2 + this.rand() * 2.5, 0.6 + this.rand() * 1.2, 0.8 + this.rand() * 1.8),
        wp: new THREE.Vector3(this.rand() * 6.28, this.rand() * 6.28, this.rand() * 6.28),
        keep: i < this.ambient,
        scale: 1,
      });
    }
    this.dummy = new THREE.Object3D();
    this.q = new THREE.Quaternion();
    this.q2 = new THREE.Quaternion();
    this.m = new THREE.Matrix4();
    this.v1 = new THREE.Vector3();
    this.v2 = new THREE.Vector3();
    this.v3 = new THREE.Vector3();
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
    this.layoutInfo = { center: center.clone(), width };
    if (!this.points) return;
    const spacing = (width / Math.sqrt(this.count * 1.25)) * 0.9;
    this.size = Math.max(0.05, spacing * 0.62);
    const aspect = this.points[0].aspect;
    this.points.forEach((p, i) => {
      const b = this.b[i];
      b.target.set(center.x + p.x * width, center.y + (p.y * width) / aspect, center.z + (this.rand() - 0.5) * 0.25);
    });
    if (!this.started) this.prepareFlights(camera);
  }

  prepareFlights(camera) {
    this.started = true;
    const r = this.rand;
    const cam = camera.position;
    this.b.forEach((b, i) => {
      if (i >= this.count) return;
      // start off-screen, all around the view
      const ang = r() * Math.PI * 2;
      const rad = 9 + r() * 7;
      b.start.set(b.target.x + Math.cos(ang) * rad * 1.3, b.target.y + Math.sin(ang) * rad * 0.8, b.target.z + (r() - 0.3) * 10);
      // two control points give each a looping, natural path
      b.c1.set(b.start.x * 0.45 + (r() - 0.5) * 6, b.start.y * 0.4 + (r() - 0.2) * 5, (b.start.z + cam.z) * 0.35 + (r() - 0.5) * 4);
      b.c2.set(b.target.x + (r() - 0.5) * 3.2, b.target.y + (r() - 0.5) * 2.6 + 0.8, b.target.z + 1.5 + r() * 2.5);
      // gather from the outside in: closer to the logo centre arrive a touch later
      const dc = Math.hypot(b.target.x - this.layoutInfo.center.x, b.target.y - this.layoutInfo.center.y);
      b.delay = 0.15 + r() * 1.0 + (1 - Math.min(dc / (this.layoutInfo.width * 0.5), 1)) * 0.35;
      b.dur = 1.8 + r() * 0.9;
      b.pos.copy(b.start);
      b.prev.copy(b.start);
    });
    this.flightEnd = Math.max(...this.b.slice(0, this.count).map((b) => b.delay + b.dur));
    if (this.quick) this.scatter(0, true);
  }

  /** Send the butterflies out from the logo (or straight to their wander spots when quick). */
  scatter(t, instant = false) {
    this.released = true;
    this.releaseT = t;
    const r = this.rand;
    const c = this.layoutInfo?.center || new THREE.Vector3();
    this.b.forEach((b, i) => {
      if (i >= this.count) return;
      b.home.set(c.x + (r() - 0.5) * 22, c.y + (r() - 0.35) * 11, c.z - 2 - r() * 12);
      if (b.keep) b.home.set(1.5 + r() * 11, (r() - 0.45) * 8, -3 - r() * 9);
      const dir = this.v1.copy(b.pos).sub(c);
      if (dir.lengthSq() < 1e-4) dir.set(r() - 0.5, r() - 0.5, 0);
      dir.normalize();
      b.start.copy(instant ? b.home : b.pos);
      b.c1.copy(b.pos).addScaledVector(dir, 2.5 + r() * 3).add(this.v2.set(0, 1 + r() * 2, 1 + r() * 2.5));
      b.c2.copy(b.home).add(this.v2.set((r() - 0.5) * 4, 2 + r() * 2, 2));
      b.delay = r() * 0.35;
      b.dur = 2.2 + r() * 1.6;
      if (instant) {
        b.pos.copy(b.home);
        b.prev.copy(b.home);
        b.delay = -99;
      }
    });
  }

  update(t, dt, camera, pointer) {
    if (!this.ready || !this.layoutInfo) return;
    const { center } = this.layoutInfo;
    const camQ = camera.quaternion;
    const camPos = camera.position;
    let arrived = 0;
    let visible = 0;

    for (let i = 0; i < this.count; i++) {
      const b = this.b[i];
      b.prev.copy(b.pos);
      let settle = 0; // 1 = sitting in the logo, facing us
      let flapAmt = 1;
      let flapSpeed = 1;

      if (!this.released) {
        const x = clamp((t - b.delay) / b.dur);
        const e = easeInOut(x);
        bezier(b.pos, b.start, b.c1, b.c2, b.target, e);
        if (x >= 1) {
          arrived++;
          // breathe in place
          b.pos.x += Math.sin(t * 0.9 + b.phase) * 0.018;
          b.pos.y += Math.sin(t * 1.3 + b.phase * 1.7) * 0.022;
        }
        settle = clamp((x - 0.82) / 0.18);
        flapAmt = 1 - settle * 0.72;
        flapSpeed = 1 - settle * 0.55;
        b.a = Math.min(1, b.a + dt * 2.5);
        // gentle repel from the pointer, then drift back
        if (pointer && pointer.active && x >= 1) {
          const dx = b.pos.x + b.push.x - pointer.world.x;
          const dy = b.pos.y + b.push.y - pointer.world.y;
          const d2 = dx * dx + dy * dy;
          const R = this.layoutInfo.width * 0.11;
          if (d2 < R * R) {
            const d = Math.sqrt(d2) || 1;
            const k = (1 - d / R) * 0.9;
            b.push.x += (dx / d) * k * dt * 6;
            b.push.y += (dy / d) * k * dt * 6;
            b.push.z += k * dt * 3;
          }
        }
        b.push.multiplyScalar(Math.exp(-dt * 2.2));
        b.pos.add(b.push);
        settle *= 1 - clamp(b.push.length() * 3);
      } else {
        const rt = t - this.releaseT;
        const x = clamp((rt - b.delay) / b.dur);
        if (x < 1) {
          bezier(b.pos, b.start, b.c1, b.c2, b.home, easeInOut(x));
          flapAmt = 1.15;
          flapSpeed = 1.1;
        } else {
          const w = b.wf;
          b.pos.set(
            b.home.x + Math.sin(t * w.x + b.wp.x) * b.wa.x,
            b.home.y + Math.sin(t * w.y + b.wp.y) * b.wa.y,
            b.home.z + Math.sin(t * w.z + b.wp.z) * b.wa.z
          );
          if (rt > 0 && b.delay > -50 && x >= 1 && !b.landed) {
            // blend from the end of the flight into the wander loop
            b.landed = t;
          }
          if (b.landed) {
            const k = clamp((t - b.landed) / 1.2);
            if (k < 1) b.pos.lerpVectors(b.home, b.pos, easeInOut(k));
          }
        }
        // the extras fade away once they have flown out
        b.a = b.keep ? Math.min(1, b.a + dt * 2) : Math.max(0, 1 - clamp((rt - 1.2 - b.delay) / 1.6));
      }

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
        this.q2.copy(camQ);
        this.dummy.quaternion.copy(this.q2);
        this.dummy.rotateZ(b.roll);
        this.dummy.rotateX(-0.25);
        this.q.slerp(this.dummy.quaternion, settle);
      }
      this.dummy.position.copy(b.pos);
      this.dummy.quaternion.copy(this.q);
      const sc = this.size * (this.released && !b.keep ? 1 : 1) * (0.55 + 0.45 * b.a);
      this.dummy.scale.setScalar(this.released && b.keep ? this.size * 1.25 : sc);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.motion.setXYZ(i, b.phase, b.speed * flapSpeed, flapAmt);
      this.alpha.setX(i, b.a);
      if (b.a > 0.01) visible++;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.motion.needsUpdate = true;
    this.alpha.needsUpdate = true;
    this.material.uniforms.uTime.value = t;
    this.material.uniforms.uOpacity.value = this.opacity;

    if (!this.released && !this.formed && arrived >= this.count * 0.97) {
      this.formed = true;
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
