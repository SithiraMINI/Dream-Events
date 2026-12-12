import * as THREE from "three";
import { byId, photoSrc } from "../app/photos.js";
import { Butterfly, PALETTES } from "./butterfly.js";
import { PhotoCard, TextureQueue } from "./cards.js";
import { createBeams, createBokeh, createColourClouds, createLanterns } from "./effects.js";
import { Swarm } from "./swarm.js";

const root = document.documentElement;
const canvas = document.getElementById("scene-canvas");
const mode = document.body.dataset.scene || "ambient";
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutBack = (x) => {
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

// Deterministic random so the layout is the same on every visit.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch (_) {
    return false;
  }
}

function announceReady() {
  root.classList.add("scene-ready");
  window.dispatchEvent(new CustomEvent("de:scene-ready"));
}

if (!canvas || !hasWebGL()) {
  root.classList.add("no-webgl");
  announceReady();
} else {
  try {
    start();
  } catch (err) {
    console.warn("Dream Events 3D scene disabled:", err);
    root.classList.add("no-webgl");
    announceReady();
  }
}

function start() {
  const isTouch = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const lowPower = isTouch || small || (navigator.hardwareConcurrency || 8) <= 4;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !lowPower,
    alpha: true,
    powerPreference: "high-performance",
  });
  let pixelRatio = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 1.75);
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 140);
  camera.position.set(0, 0, 12);
  const textures = new TextureQueue(renderer, 3);

  // ---------- ambient layer (every page) ----------
  const bokeh = createBokeh(lowPower ? 140 : 320, pixelRatio);
  scene.add(bokeh);

  const companions = [];
  const companionCount = lowPower ? 5 : 9;
  const rnd = seeded(7);
  for (let i = 0; i < companionCount; i++) {
    const b = new Butterfly({ palette: PALETTES[i % PALETTES.length], scale: 0.17 + rnd() * 0.14, detail: false, seed: rnd() });
    b.path = {
      c: new THREE.Vector3((rnd() - 0.5) * 10, (rnd() - 0.5) * 4, (rnd() - 0.5) * 6),
      a: new THREE.Vector3(3 + rnd() * 4, 0.8 + rnd() * 1.6, 2 + rnd() * 3),
      w: new THREE.Vector3(0.12 + rnd() * 0.2, 0.2 + rnd() * 0.3, 0.1 + rnd() * 0.2),
      p: new THREE.Vector3(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28),
    };
    companions.push(b);
    scene.add(b.group);
  }

  // ---------- page specific ----------
  const isHome = mode === "home";
  const heroEl = document.getElementById("hero");
  const journeyEl = document.getElementById("journey");
  const heroCards = [];
  const tunnelCards = [];
  const swarm = [];
  let heroButterfly = null;
  let lanterns = null;
  let clouds = null;
  let beams = null;
  const SPAN = 24; // world units per journey chapter
  const LEAD = 6;
  let chapters = [];

  const debugNoCards = new URLSearchParams(location.search).has("nocards");
  let swarm0 = null;
  let swarmT0 = -1;
  let released = !isHome || reduceMotion;
  if (isHome && !reduceMotion) {
    swarm0 = new Swarm({ count: lowPower ? 170 : 320, ambient: lowPower ? 8 : 16, quick: root.classList.contains("welcome-quick"), pixelRatio, dust: lowPower ? 900 : 1800 });
    swarm0.objects.forEach((o) => scene.add(o));
    swarm0.init("/assets/brand/logo-mark.png").then(() => {
      layoutSwarm();
      root.classList.add("swarm-on");
    });
  }
  window.addEventListener("de:welcome-release", () => {
    released = true;
    introStart = t;
    if (swarm0 && !swarm0.released) swarm0.scatter(t - Math.max(swarmT0, 0));
  });
  if (isHome) {
    heroButterfly = new Butterfly({ palette: PALETTES[0], scale: 1.25, seed: 0.37 });
    scene.add(heroButterfly.group);

    const heroIds = (heroEl?.dataset.photos || "").split(",").map((s) => s.trim()).filter((id) => byId[id]);
    if (!debugNoCards) heroIds.forEach((id) => {
      const card = new PhotoCard(byId[id], 1.3, { maxHeight: 1.6, near: [2.0, 4.0] });
      heroCards.push(card);
      scene.add(card.mesh);
      textures.load(photoSrc(id, "md"), true).then((t) => t && card.setTexture(t));
    });

    lanterns = createLanterns({ count: lowPower ? 16 : 28, zMin: -5, zMax: -34, xSpread: 9, ySpread: [-3.5, 6], pixelRatio });
    scene.add(lanterns.group);

    if (journeyEl) {
      chapters = [...journeyEl.querySelectorAll("[data-chapter]")];
      const r = seeded(21);
      chapters.forEach((ch, k) => {
        const ids = (ch.dataset.photos || "").split(",").map((s) => s.trim()).filter((id) => byId[id]);
        const zStart = LEAD - k * SPAN - 5;
        ids.forEach((id, j) => {
          const card = new PhotoCard(byId[id], 2.5, { maxHeight: 2.7, near: [1.4, 3.8], far: [30, 56] });
          const side = (j % 2 === 0 ? 1 : -1) * (k % 2 === 0 ? 1 : -1);
          card.base = {
            x: side * (2.7 + r() * 1.3),
            y: (r() - 0.5) * 2.2 + ((j % 3) - 1) * 0.45,
            z: zStart - j * ((SPAN - 4) / Math.max(ids.length, 1)),
            ry: -side * (0.38 + r() * 0.12),
            rz: (r() - 0.5) * 0.08,
            bob: r() * 6.28,
          };
          card.mesh.position.set(card.base.x, card.base.y, card.base.z);
          card.mesh.rotation.set(0, card.base.ry, card.base.rz);
          card.url = photoSrc(id, "md");
          tunnelCards.push(card);
          scene.add(card.mesh);
        });
      });

      const zArtists = LEAD - SPAN * 1 - 13;
      beams = createBeams({ zCenter: zArtists, count: lowPower ? 4 : 6, width: 11 });
      scene.add(beams.group);

      clouds = createColourClouds({ count: lowPower ? 26 : 48, zMin: LEAD - SPAN * 2 - 2, zMax: LEAD - SPAN * 3 + 2, pixelRatio });
      scene.add(clouds.points);

      const finaleZ = LEAD - SPAN * chapters.length - 2;
      const rs = seeded(99);
      for (let i = 0; i < (lowPower ? 7 : 12); i++) {
        const b = new Butterfly({ palette: PALETTES[i % PALETTES.length], scale: 0.22 + rs() * 0.2, detail: false, seed: rs() });
        b.orbit = { r: 1.4 + rs() * 2.8, speed: (0.25 + rs() * 0.35) * (rs() < 0.5 ? -1 : 1), phase: rs() * 6.28, tilt: (rs() - 0.5) * 1.2, y: (rs() - 0.5) * 2.4 };
        b.center = new THREE.Vector3(0, 0.3, finaleZ);
        swarm.push(b);
        scene.add(b.group);
      }
    }
  } else {
    // Gentle lanterns + a featured butterfly beside the page hero
    lanterns = createLanterns({ count: lowPower ? 8 : 16, zMin: 0, zMax: -26, xSpread: 11, ySpread: [-6, 6], pixelRatio });
    scene.add(lanterns.group);
    if (document.querySelector("[data-hero-butterfly]")) {
      heroButterfly = new Butterfly({ palette: PALETTES[0], scale: 0.95, seed: 0.61 });
      scene.add(heroButterfly.group);
    }
  }

  // ---------- layout ----------
  const L = {
    portrait: false,
    heroCenter: new THREE.Vector3(3.2, 0.2, 0),
    orbitR: 3.1,
    tunnelScale: 1,
    baseFov: 40,
  };
  const measure = { heroTop: 0, heroH: 1, jTop: 0, jH: 1, vh: 1 };

  function layout() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    L.portrait = camera.aspect < 0.95;
    L.baseFov = L.portrait ? 56 : 40;
    camera.fov = L.baseFov;
    camera.updateProjectionMatrix();

    if (L.portrait) {
      L.heroCenter.set(0, 3.5, -2.2);
      L.orbitR = 2.15;
      L.tunnelScale = 0.58;
    } else {
      const wide = camera.aspect > 1.55;
      L.heroCenter.set(wide ? 3.45 : 2.7, 0.15, 0);
      L.orbitR = wide ? 3.0 : 2.6;
      L.tunnelScale = 1;
    }
    const cardScale = L.portrait ? 0.72 : 1;
    heroCards.forEach((c) => (c.layoutScale = cardScale));
    tunnelCards.forEach((c) => {
      c.mesh.position.x = c.base.x * L.tunnelScale;
      c.mesh.scale.setScalar(L.portrait ? 0.7 : 1);
    });
    if (heroButterfly) heroButterfly.baseScale = isHome ? (L.portrait ? 0.82 : 1.25) : L.portrait ? 0.6 : 0.95;
    layoutSwarm();
    measureDom();
    if (reduceMotion) render(0);
  }

  // The logo formation sits in the upper middle of the screen, above the welcome words.
  function layoutSwarm() {
    if (!swarm0 || !swarm0.points) return;
    const D = 19; // camera distance during the welcome (see the intro dolly below)
    const hh = D * Math.tan(THREE.MathUtils.degToRad(L.baseFov / 2));
    const hw = hh * camera.aspect;
    const center = new THREE.Vector3(0, (L.portrait ? 0.2 : 0.17) * hh, 0);
    const width = Math.min(hw * 2 * (L.portrait ? 0.72 : 0.3), hh * 2 * 0.62 * (441 / 254));
    camera.position.set(0, 0, D);
    camera.lookAt(0, 0, D - 12);
    camera.updateMatrixWorld();
    swarm0.layout(center, width, camera);
    if (swarmT0 < 0) swarmT0 = t;
    // tell the welcome overlay where the logo sits on screen
    const sc = center.clone().project(camera);
    root.style.setProperty("--logo-y", `${((1 - sc.y) / 2) * 100}vh`);
    root.style.setProperty("--logo-w", `${(width / (hw * 2)) * 100}vw`);
  }

  function measureDom() {
    const sy = window.scrollY;
    measure.vh = window.innerHeight;
    if (heroEl) {
      const r = heroEl.getBoundingClientRect();
      measure.heroTop = r.top + sy;
      measure.heroH = Math.max(r.height, 1);
    }
    if (journeyEl) {
      const r = journeyEl.getBoundingClientRect();
      measure.jTop = r.top + sy;
      measure.jH = Math.max(r.height, 1);
    }
  }

  window.addEventListener("resize", layout);
  if ("ResizeObserver" in window) new ResizeObserver(() => measureDom()).observe(document.body);

  // ---------- input ----------
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const ndc = new THREE.Vector2(9, 9);
  window.addEventListener(
    "pointermove",
    (e) => {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = -((e.clientY / window.innerHeight) * 2 - 1);
      ndc.set(mouse.tx, mouse.ty);
    },
    { passive: true }
  );
  if (window.DeviceOrientationEvent && isTouch) {
    window.addEventListener(
      "deviceorientation",
      (e) => {
        if (e.gamma == null) return;
        mouse.tx = clamp(e.gamma / 30, -1, 1);
        mouse.ty = clamp((e.beta - 45) / 30, -1, 1) * -0.5;
      },
      { passive: true }
    );
  }

  const raycaster = new THREE.Raycaster();
  const pointer = { active: false, world: new THREE.Vector3() };
  let pointerSeen = false;
  window.addEventListener("pointermove", () => (pointerSeen = true), { once: true, passive: true });
  let hovered = null;
  if (isHome && heroEl) {
    heroEl.addEventListener("click", (e) => {
      if (e.target.closest("a, button, input, textarea, select")) return;
      if (hovered) window.dispatchEvent(new CustomEvent("de:photo", { detail: { id: hovered.photo.id } }));
    });
  }

  // ---------- frame loop ----------
  const clock = new THREE.Timer();
  let t = 0;
  let camZ = isHome ? 19 : 12;
  let camY = 0;
  let lastScroll = window.scrollY;
  let velocity = 0;
  let introStart = isHome && !reduceMotion ? Infinity : -1;
  let readySent = false;
  let frameTimes = [];
  const tmpV = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();
  const hoverQ = new THREE.Quaternion();
  const flyQ = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const lookTarget = new THREE.Object3D();
  const camLook = new THREE.Vector3();

  const introFrom = new THREE.Vector3(-10, -5.5, 5);
  const introC1 = new THREE.Vector3(-4, 4.5, 5);
  const introC2 = new THREE.Vector3(6, -2.5, 3);
  function bezier(out, a, b, c, d, x) {
    const u = 1 - x;
    out.set(0, 0, 0)
      .addScaledVector(a, u * u * u)
      .addScaledVector(b, 3 * u * u * x)
      .addScaledVector(c, 3 * u * x * x)
      .addScaledVector(d, x * x * x);
    return out;
  }

  function scrollState() {
    const sy = window.scrollY;
    const s = { sy, heroP: 0, jP: 0, after: 0, inJourney: false };
    if (heroEl) s.heroP = clamp((sy - measure.heroTop) / measure.heroH);
    if (journeyEl) {
      const range = Math.max(measure.jH - measure.vh, 1);
      s.jP = clamp((sy - measure.jTop) / range);
      s.after = Math.max(0, sy - (measure.jTop + range));
      s.inJourney = sy >= measure.jTop - measure.vh * 0.2 && sy <= measure.jTop + range;
    }
    return s;
  }

  function render(dtIn) {
    const dt = Math.min(dtIn, 0.05);
    if (!reduceMotion) t += dt;
    else t = 1.6;

    const s = scrollState();
    velocity = damp(velocity, (s.sy - lastScroll) / Math.max(dt, 0.001), 4, dt);
    lastScroll = s.sy;

    mouse.x = damp(mouse.x, mouse.tx, 3, dt);
    mouse.y = damp(mouse.y, mouse.ty, 3, dt);

    // intro progress
    if (introStart < 0) introStart = t;
    if (!released && isHome) introStart = Infinity;
    const intro = reduceMotion || !isHome ? 1 : clamp((t - introStart - 0.25) / 2.8);
    const introE = easeInOut(intro);

    // ----- camera -----
    let targetZ = 12;
    let targetY = 0;
    if (isHome && !reduceMotion) {
      if (journeyEl && s.sy >= measure.jTop) targetZ = LEAD - s.jP * SPAN * chapters.length;
      else targetZ = 12 - (12 - LEAD) * s.heroP;
      targetY = -s.after * 0.0018;
      // intro dolly
      targetZ += (1 - introE) * 7;
    } else if (!isHome) {
      targetY = -s.sy * 0.0016;
    }
    camZ = reduceMotion ? targetZ : damp(camZ, targetZ, 5, dt);
    camY = reduceMotion ? targetY : damp(camY, targetY, 5, dt);
    const sway = s.inJourney ? Math.sin(camZ * 0.12) * 0.45 : 0;
    camera.position.set(mouse.x * 0.55 + sway, mouse.y * 0.3 + camY + (s.inJourney ? Math.cos(camZ * 0.09) * 0.25 : 0), camZ);
    camLook.set(mouse.x * 0.15 + sway * 0.4, camY + mouse.y * 0.08, camZ - 12);
    camera.lookAt(camLook);
    const speed = Math.abs(velocity);
    camera.rotation.z += clamp(velocity * 0.00002, -0.04, 0.04);
    const targetFov = L.baseFov + (s.inJourney ? Math.min(speed * 0.004, 7) : 0);
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov = damp(camera.fov, targetFov, 4, dt);
      camera.updateProjectionMatrix();
    }

    // ----- ambient -----
    bokeh.material.uniforms.uTime.value = t;
    bokeh.material.uniforms.uCamZ.value = camZ;
    bokeh.material.uniforms.uCamY.value = camY;

    const rig = tmpV2.set(0, camY, camZ - 9);
    for (const b of companions) {
      const P = b.path;
      const pos = tmpV.set(
        rig.x + P.c.x + P.a.x * Math.sin(P.w.x * t + P.p.x),
        rig.y + P.c.y + P.a.y * Math.sin(P.w.y * t + P.p.y),
        rig.z + P.c.z + P.a.z * Math.sin(P.w.z * t + P.p.z)
      );
      const t2 = t + 0.08;
      lookTarget.position.set(
        rig.x + P.c.x + P.a.x * Math.sin(P.w.x * t2 + P.p.x),
        rig.y + P.c.y + P.a.y * Math.sin(P.w.y * t2 + P.p.y) + 0.02,
        rig.z + P.c.z + P.a.z * Math.sin(P.w.z * t2 + P.p.z)
      );
      b.group.position.copy(pos);
      b.group.lookAt(lookTarget.position);
      b.group.rotateZ(Math.sin(t * 0.9 + b.phase) * 0.25);
      b.flap(t, 1, 1);
    }

    if (lanterns) {
      lanterns.update(t, reduceMotion ? 0 : dt);
      if (!isHome) lanterns.group.position.y = camY * 0.6;
    }

    // how far we are into the journey (hides tunnel while in the hero)
    const jf = isHome ? clamp((s.heroP - 0.3) / 0.55) : 0;
    const heroFade = isHome ? 1 - clamp((s.heroP - 0.45) / 0.5) : 1;

    // ----- hero butterfly -----
    if (heroButterfly) {
      const hb = heroButterfly;
      const c = isHome ? L.heroCenter : tmpV.set(L.portrait ? 1.6 : 4.2, (L.portrait ? 3.2 : 1.2) + camY * 0.4, 1);
      const hoverPos = tmpV2.set(c.x + Math.sin(t * 0.6) * 0.18, c.y + Math.sin(t * 0.9) * 0.22, c.z + Math.sin(t * 0.4) * 0.2);
      euler.set(-1.08 + Math.sin(t * 0.7) * 0.07 - mouse.y * 0.15, 0.42 + mouse.x * 0.3, 0.2 + Math.sin(t * 0.5) * 0.05);
      hoverQ.setFromEuler(euler);
      if (intro < 1 && isHome) {
        const x = easeOutCubic(intro);
        bezier(hb.group.position, introFrom, introC1, introC2, hoverPos, x);
        bezier(lookTarget.position, introFrom, introC1, introC2, hoverPos, Math.min(1, x + 0.03));
        lookTarget.position.y += 0.05;
        const p0 = hb.group.position.clone();
        hb.group.lookAt(lookTarget.position);
        flyQ.copy(hb.group.quaternion);
        hb.group.position.copy(p0);
        hb.group.quaternion.copy(flyQ).slerp(hoverQ, clamp((x - 0.55) / 0.45));
        hb.flap(t, 1, 1.25);
      } else {
        hb.group.position.copy(hoverPos);
        hb.group.quaternion.copy(hoverQ);
        hb.flap(t, 0.55, 0.42);
      }
      hb.group.scale.setScalar(hb.baseScale * (isHome ? 0.6 + 0.4 * easeOutCubic(intro) : 1));
      hb.opacity = isHome ? heroFade : clamp(1 - window.scrollY / (measure.vh * 1.1));
      hb.group.visible = hb.opacity > 0.01 && (!isHome || intro > 0);
    }

    // ----- hero photo orbit -----
    if (heroCards.length) {
      const N = heroCards.length;
      const c = L.heroCenter;
      hovered = null;
      if (s.heroP < 0.6 && intro >= 1 && !isTouch) {
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(heroCards.map((h) => h.mesh), false);
        for (const hit of hits) {
          const card = hit.object.userData.card;
          if (card.hitsCard(hit)) {
            hovered = card;
            break;
          }
        }
      }
      document.body.classList.toggle("is-card-hover", !!hovered);
      heroCards.forEach((card, i) => {
        const theta = (i / N) * Math.PI * 2 + t * 0.075 + (1 - introE) * 2.2;
        const R = L.orbitR * (0.55 + 0.45 * introE);
        card.mesh.position.set(
          c.x + R * Math.cos(theta),
          c.y + Math.sin(theta) * 0.75 * (L.portrait ? 0.7 : 1) + Math.cos(theta) * 0.22,
          c.z + R * Math.sin(theta) * 0.9
        );
        card.mesh.quaternion.copy(camera.quaternion);
        card.mesh.rotateY(-Math.cos(theta) * 0.28);
        card.mesh.rotateZ(Math.sin(theta + i) * 0.05);
        const pop = clamp((intro - 0.2 - i * 0.05) / 0.5);
        card.hoverTarget = hovered === card ? 1 : 0;
        card.mesh.scale.setScalar((card.layoutScale || 1) * easeOutBack(pop) * (1 + card.hover * 0.1));
        card.material.uniforms.uOpacity.value = clamp(pop * 2) * heroFade;
        card.mesh.visible = heroFade > 0.01;
        card.update(t, dt);
      });
    }

    // ----- journey tunnel -----
    if (tunnelCards.length) {
      const showTunnel = !reduceMotion;
      for (const card of tunnelCards) {
        const rel = camZ - card.base.z; // >0 when card is ahead
        card.mesh.visible = showTunnel && jf > 0.01 && rel > -2 && rel < 62;
        card.material.uniforms.uOpacity.value = jf;
        if (!card.mesh.visible) continue;
        card.mesh.position.y = card.base.y + Math.sin(t * 0.5 + card.base.bob) * 0.12;
        card.mesh.rotation.y = card.base.ry + Math.sin(t * 0.3 + card.base.bob) * 0.04;
        if (!card.requested && rel < 70) {
          card.requested = true;
          textures.load(card.url).then((tx) => tx && card.setTexture(tx));
        }
        card.update(t, dt);
      }
      if (beams) {
        beams.update(t);
        beams.setOpacity(jf);
        beams.group.visible = showTunnel && jf > 0.01;
      }
      if (clouds) {
        clouds.update(t);
        clouds.setOpacity(jf);
        clouds.points.visible = showTunnel && jf > 0.01;
      }
      const swarmFade = clamp(1 - s.after / (measure.vh * 0.9));
      for (const b of swarm) {
        const o = b.orbit;
        const a = t * o.speed + o.phase;
        b.group.position.set(
          b.center.x + Math.cos(a) * o.r,
          b.center.y + o.y + Math.sin(a * 1.3) * 0.4 + camY,
          b.center.z + Math.sin(a) * o.r * 0.7
        );
        lookTarget.position.set(
          b.center.x + Math.cos(a + 0.1 * Math.sign(o.speed)) * o.r,
          b.group.position.y + 0.03,
          b.center.z + Math.sin(a + 0.1 * Math.sign(o.speed)) * o.r * 0.7
        );
        b.group.lookAt(lookTarget.position);
        b.group.rotateZ(o.tilt);
        b.flap(t, 1, 0.9);
        b.opacity = swarmFade;
        b.group.visible = showTunnel && swarmFade > 0.01 && camZ - b.center.z < 60;
      }
    }

    // ----- welcome swarm -----
    if (swarm0 && swarm0.ready && swarmT0 >= 0) {
      const st = t - swarmT0;
      pointer.active = !swarm0.released && Math.abs(mouse.tx) < 1 && pointerSeen;
      pointer.nx = pointerSeen ? mouse.x : 0;
      pointer.ny = pointerSeen ? mouse.y : 0;
      if (pointer.active) {
        raycaster.setFromCamera(ndc, camera);
        const k = (swarm0.layoutInfo.center.z - raycaster.ray.origin.z) / raycaster.ray.direction.z;
        pointer.world.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, k);
      }
      swarm0.opacity = heroFade;
      swarm0.update(st, dt, camera, pointer);
      swarm0.mesh.visible = heroFade > 0.01;
    }

    renderer.render(scene, camera);

    if (!readySent && (t > 0.9 || reduceMotion)) {
      readySent = true;
      announceReady();
    }
  }

  // prefetch the journey photos once the intro has settled
  if (isHome && !reduceMotion) {
    const prefetch = () => tunnelCards.forEach((c) => {
      if (!c.requested) {
        c.requested = true;
        textures.load(c.url).then((tx) => tx && c.setTexture(tx));
      }
    });
    window.addEventListener("scroll", prefetch, { once: true, passive: true });
    setTimeout(() => ("requestIdleCallback" in window ? requestIdleCallback(prefetch) : prefetch()), 3500);
  }

  layout();

  if (reduceMotion) {
    render(0.016);
    window.addEventListener("resize", () => render(0.016));
    let raf = 0;
    window.addEventListener(
      "scroll",
      () => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => render(0.016));
      },
      { passive: true }
    );
    return;
  }

  function loop() {
    clock.update();
    const dt = clock.getDelta();
    render(dt);
    // adaptive resolution: drop the pixel ratio if frames are slow
    frameTimes.push(dt);
    if (frameTimes.length >= 90) {
      const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
      frameTimes = [];
      if (avg > 0.024 && pixelRatio > 1) {
        pixelRatio = Math.max(1, pixelRatio - 0.25);
        renderer.setPixelRatio(pixelRatio);
        layout();
      }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
