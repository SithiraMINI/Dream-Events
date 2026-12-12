import * as THREE from "three";
import {
  beamFragment,
  beamVertex,
  bokehFragment,
  bokehVertex,
  glowFragment,
  glowVertex,
  lanternFragment,
  lanternVertex,
} from "./shaders.js";

const rand = (a, b) => a + Math.random() * (b - a);
const srgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Endless drifting bokeh that wraps around the camera. */
export function createBokeh(count, pixelRatio) {
  const colours = ["#8fd6e8", "#5fb8b3", "#ffffff", "#b9e6f2", "#3f7fb0", "#ffffff", "#f5c77a"];
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rand(-16, 16);
    pos[i * 3 + 1] = rand(-10, 10);
    pos[i * 3 + 2] = rand(0, 46);
    const c = srgb(colours[(Math.random() * colours.length) | 0]);
    col.set(c, i * 3);
    size[i] = Math.random() < 0.1 ? rand(26, 46) : rand(5, 16);
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: bokehVertex,
    fragmentShader: bokehFragment,
    uniforms: {
      uTime: { value: 0 },
      uCamZ: { value: 0 },
      uCamY: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uRange: { value: 46 },
      uSpeed: { value: 0.12 },
    },
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = -1;
  return points;
}

/** Sky lanterns (the Mihiraviye signature) with soft halos. */
export function createLanterns({ count, zMin, zMax, xSpread = 9, ySpread = [-3, 6], pixelRatio }) {
  const geo = new THREE.CylinderGeometry(0.15, 0.11, 0.3, 14, 1, true);
  const mat = new THREE.ShaderMaterial({
    vertexShader: lanternVertex,
    fragmentShader: lanternFragment,
    uniforms: { uTime: { value: 0 } },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;

  const items = [];
  for (let i = 0; i < count; i++) {
    items.push({
      x: rand(-xSpread, xSpread),
      y: rand(ySpread[0], ySpread[1]),
      z: rand(zMax, zMin),
      s: rand(0.6, 1.4),
      speed: rand(0.08, 0.22),
      sway: rand(0, Math.PI * 2),
      yMin: ySpread[0],
      yMax: ySpread[1],
    });
  }

  const haloPos = new Float32Array(count * 3);
  const haloCol = new Float32Array(count * 3);
  const haloSize = new Float32Array(count);
  const haloAlpha = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    haloCol.set(srgb("#ffb54d"), i * 3);
    haloSize[i] = 120 * items[i].s;
    haloAlpha[i] = 0.32;
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute("position", new THREE.BufferAttribute(haloPos, 3));
  hg.setAttribute("aColor", new THREE.BufferAttribute(haloCol, 3));
  hg.setAttribute("aSize", new THREE.BufferAttribute(haloSize, 1));
  hg.setAttribute("aAlpha", new THREE.BufferAttribute(haloAlpha, 1));
  const halos = new THREE.Points(
    hg,
    new THREE.ShaderMaterial({
      vertexShader: glowVertex,
      fragmentShader: glowFragment,
      uniforms: { uPixelRatio: { value: pixelRatio }, uTime: { value: 0 }, uOpacity: { value: 1 } },
      transparent: true,
      depthWrite: false,
    })
  );
  halos.frustumCulled = false;

  const group = new THREE.Group();
  group.add(halos, mesh);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();

  function update(t, dt) {
    for (let i = 0; i < count; i++) {
      const it = items[i];
      it.y += it.speed * dt;
      if (it.y > it.yMax) it.y = it.yMin;
      const x = it.x + Math.sin(t * 0.4 + it.sway) * 0.25;
      p.set(x, it.y, it.z);
      e.set(Math.sin(t * 0.7 + it.sway) * 0.08, 0, Math.cos(t * 0.5 + it.sway) * 0.08);
      q.setFromEuler(e);
      sc.setScalar(it.s);
      m.compose(p, q, sc);
      mesh.setMatrixAt(i, m);
      haloPos[i * 3] = x;
      haloPos[i * 3 + 1] = it.y - 0.02 * it.s;
      haloPos[i * 3 + 2] = it.z;
    }
    mesh.instanceMatrix.needsUpdate = true;
    hg.attributes.position.needsUpdate = true;
  }
  update(0, 0);
  return { group, update, halos };
}

/** Clouds of Holi colour for the Colours of Love chapter. */
export function createColourClouds({ count, zMin, zMax, pixelRatio }) {
  const colours = ["#ff5fa2", "#ffd84d", "#a77bff", "#4fd1e8", "#ff9a3c", "#7be08a"];
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const alpha = new Float32Array(count);
  const base = [];
  for (let i = 0; i < count; i++) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const b = [side * rand(1.2, 7), rand(-3.2, 3.5), rand(zMax, zMin), Math.random() * 6.28];
    base.push(b);
    col.set(srgb(colours[i % colours.length]), i * 3);
    size[i] = rand(60, 220);
    alpha[i] = rand(0.12, 0.3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
  const pts = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      vertexShader: glowVertex,
      fragmentShader: glowFragment,
      uniforms: { uPixelRatio: { value: pixelRatio }, uTime: { value: 0 }, uOpacity: { value: 1 } },
      transparent: true,
      depthWrite: false,
    })
  );
  pts.frustumCulled = false;
  function update(t) {
    for (let i = 0; i < count; i++) {
      const b = base[i];
      pos[i * 3] = b[0] + Math.sin(t * 0.25 + b[3]) * 0.6;
      pos[i * 3 + 1] = b[1] + Math.cos(t * 0.2 + b[3]) * 0.4;
      pos[i * 3 + 2] = b[2];
    }
    geo.attributes.position.needsUpdate = true;
  }
  update(0);
  return { points: pts, update, setOpacity: (o) => (pts.material.uniforms.uOpacity.value = o) };
}

/** Sweeping stage light beams for the artists chapter. */
export function createBeams({ zCenter, count = 5, width = 9 }) {
  const group = new THREE.Group();
  const beams = [];
  const colours = ["#6fc9ee", "#9fe0ff", "#ffffff", "#4f9fd8", "#b5ecf7"];
  for (let i = 0; i < count; i++) {
    const len = 11;
    const geo = new THREE.CylinderGeometry(0.06, 1.3, len, 24, 1, true);
    geo.translate(0, -len / 2, 0); // pivot at the lamp
    const mat = new THREE.ShaderMaterial({
      vertexShader: beamVertex,
      fragmentShader: beamFragment,
      uniforms: { uColor: { value: new THREE.Color().setRGB(...srgb(colours[i % colours.length])) }, uOpacity: { value: 0.32 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // Invert along so it is bright at the lamp: uv.y = 1 at top of cylinder.
    const mesh = new THREE.Mesh(geo, mat);
    const x = -width / 2 + (width / (count - 1)) * i;
    mesh.position.set(x, 5.2, zCenter + rand(-6, 6));
    beams.push({ mesh, phase: rand(0, 6.28), speed: rand(0.35, 0.6) });
    group.add(mesh);
  }
  function setOpacity(o) {
    for (const b of beams) b.mesh.material.uniforms.uOpacity.value = 0.32 * o;
  }
  function update(t) {
    for (const b of beams) {
      b.mesh.rotation.z = Math.sin(t * b.speed + b.phase) * 0.45;
      b.mesh.rotation.x = Math.cos(t * b.speed * 0.8 + b.phase) * 0.25 + 0.15;
    }
  }
  return { group, update, setOpacity };
}
